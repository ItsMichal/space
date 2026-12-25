import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './index.js';
import { Xmas, xmas, phoneKey, adminKey, roomOf } from './xmas.js';

const MAC = 'ab'.repeat(32), PHONE = await phoneKey(MAC), ROOM = await roomOf(PHONE), BOSS = await adminKey(MAC), ADMIN = await roomOf(BOSS);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// one mailbox with short times; `phone` and `mac` go through the Worker's own route
function box(times = {}) {
  const o = new Xmas(null, null, { poll: 120, again: 80, answer: 600, away: 250, ...times });
  const env = { XMAS: { idFromName: (n) => n, get: () => ({ fetch: (url, init) => o.fetch(new Request(url, init)) }) } };
  const call = (path, init) => xmas(new Request(`https://halmic.com/api/xmas${path}`, init), env, ROOM, ADMIN);
  return {
    o, call,
    phone: (path, init = {}) => call(`/g${path}`, { ...init, headers: { 'x-key': PHONE } }),
    next: () => call('/mac/next', { headers: { 'x-key': MAC } }),
    answer: (id, body, code = 200, type = 'application/json') => call(`/mac/answer/${id}`, { method: 'POST', body, headers: { 'x-key': MAC, 'x-code': String(code), 'content-type': type } }),
  };
}
const until = async (f) => { while (!f()) await sleep(1); };
const settled = (b) => until(() => b.o.poll);   // the poll has arrived
const id = (r) => r.headers.get('x-id');

test('xmas: a question reaches the waiting Mac and its answer comes back', async () => {
  const b = box(), poll = b.next();
  await settled(b);
  const asked = b.phone('/solved/S1', { method: 'POST', body: 'hi' });
  const q = await poll;
  assert.deepEqual([q.status, q.headers.get('x-method'), q.headers.get('x-path'), await q.text()], [200, 'POST', '/solved/S1', 'hi']);
  assert.equal((await b.answer(id(q), '{"ok":1}', 409)).status, 204);
  const a = await asked;
  assert.deepEqual([a.status, a.headers.get('content-type'), await a.text()], [409, 'application/json', '{"ok":1}']);
  for (const [k, v] of [['cache-control', 'no-store'], ['x-robots-tag', 'noindex'], ['x-content-type-options', 'nosniff']]) assert.equal(a.headers.get(k), v);
  assert.equal((await b.answer(id(q), 'late')).status, 204);   // a repeated answer is fine
  assert.equal(b.o.open.size, 0);
});

test('xmas: only the admin key reaches the admin page, and the Mac is told', async () => {
  const b = box(), as = (key, path) => b.call(path, { headers: { 'x-key': key, 'x-admin': '1' } });
  for (const [k, p] of [[PHONE, '/a/state'], [MAC, '/a/state'], ['0'.repeat(32), '/a/state'], ['', '/a/state'], [BOSS, '/g/state'], [BOSS, '/mac/next']]) assert.equal((await as(k, p)).status, 404);
  let poll = b.next();
  await settled(b);
  let asked = as(BOSS, '/a/state');
  let q = await poll;
  assert.deepEqual([q.headers.get('x-path'), q.headers.get('x-admin')], ['/state', '1']);
  await b.answer(id(q), 'yes');
  assert.equal(await (await asked).text(), 'yes');
  poll = b.next(); asked = as(PHONE, '/g/a/state');   // a phone that claims to be the admin
  q = await poll;
  assert.equal(q.headers.get('x-admin'), null);
  await b.answer(id(q), '');
  await asked;
});

test('xmas: binary answers and answers without a body', async () => {
  const b = box(), png = new Uint8Array([0, 255, 128, 10]);
  let poll = b.next();
  await settled(b);
  let asked = b.phone('/sticker/S1');
  await b.answer(id(await poll), png, 200, 'image/png');
  assert.deepEqual(new Uint8Array(await (await asked).arrayBuffer()), png);
  poll = b.next(); asked = b.phone('/x');
  await b.answer(id(await poll), '', 204);
  assert.equal((await asked).status, 204);
  poll = b.next(); asked = b.phone('/x');
  await b.answer(id(await poll), '', 'nonsense');
  assert.equal((await asked).status, 502);
});

test('xmas: questions are handed out one by one, oldest first', async () => {
  const b = box();
  await b.next();
  const asked = [], got = [];
  for (const p of ['/a', '/b', '/c']) { asked.push(b.phone(p)); await until(() => b.o.open.size === asked.length); }
  for (let i = 0; i < 3; i++) { const q = await b.next(); got.push(q.headers.get('x-path')); await b.answer(id(q), q.headers.get('x-path')); }
  assert.deepEqual(got, ['/a', '/b', '/c']);
  assert.deepEqual(await Promise.all(asked.map(async (a) => (await a).text())), got);
});

test('xmas: an empty poll ends with 204, and a newer poll replaces an older one', async () => {
  const b = box(), first = b.next();
  await settled(b);
  const second = b.next();
  assert.equal((await first).status, 204);
  const asked = b.phone('/state'), q = await second;
  assert.equal(q.status, 200);
  await b.answer(id(q), 'x');
  assert.equal((await asked).status, 200);
  assert.equal((await b.next()).status, 204);
});

test('xmas: the Mac is away (never asked, or not for a while) -> 503 at once', async () => {
  const b = box();
  const quick = async () => { const t = Date.now(), r = await b.phone('/state'); assert.equal(r.status, 503); assert.ok(Date.now() - t < 300); };
  await quick();
  await b.next();
  await sleep(270);
  await quick();
  assert.equal(b.o.open.size, 0);
});

test('xmas: no answer in time -> 503, and the question is dropped', async () => {
  const b = box({ answer: 50, again: 1000 }), poll = b.next();
  await settled(b);
  const asked = b.phone('/state');
  await poll;
  assert.equal((await asked).status, 503);
  assert.equal(b.o.open.size, 0);
  assert.equal((await b.next()).status, 204);
});

test('xmas: a question lost with a dead poll is handed out again, before newer ones, with the same id', async () => {
  const b = box({ poll: 300, again: 40 }), dead = b.next();
  await settled(b);
  const asked = b.phone('/solved/S1', { method: 'POST', body: 'x' });
  const lost = id(await dead);
  const q = await b.next();   // already waiting when the 40 ms are over
  assert.equal(id(q), lost);
  assert.equal(await q.text(), 'x');
  await b.answer(id(q), 'ok');
  assert.equal(await (await asked).text(), 'ok');
  await sleep(50);
  assert.equal((await Promise.race([b.next(), sleep(60).then(() => 'none')])), 'none');   // answered, so never again
});

test('xmas: at most 40 open questions, bodies up to 1 MB', async () => {
  const b = box({ answer: 400 });
  await b.next();
  const asked = Array.from({ length: 40 }, () => b.phone('/state'));
  await until(() => b.o.open.size === 40);
  const t = Date.now();
  assert.equal((await b.phone('/state')).status, 503);
  assert.ok(Date.now() - t < 300);
  await Promise.all(asked);
  assert.equal((await b.phone('/x', { method: 'POST', body: new Uint8Array((1 << 20) + 1) })).status, 413);
});

test('xmas: wrong keys, the phone key on the Mac side and unknown paths are 404', async () => {
  const b = box();
  const code = async (path, key, init = {}) => (await b.call(path, { ...init, headers: key ? { 'x-key': key } : {} })).status;
  assert.equal(await code('/g/state'), 404);
  assert.equal(await code('/g/state', '0'.repeat(20)), 404);
  assert.equal(await code('/g/state', MAC), 404);
  assert.equal(await code('/mac/next'), 404);
  assert.equal(await code('/mac/next', PHONE), 404);
  assert.equal(await code('/mac/next', 'cd'.repeat(32)), 404);
  assert.equal(await code(`/mac/answer/${crypto.randomUUID()}`, PHONE, { method: 'POST' }), 404);
  assert.equal(await code('/mac/other', MAC), 404);
  assert.equal(await code('/g/state', PHONE, { method: 'DELETE' }), 404);
  assert.equal(await code('/', PHONE), 404);
  assert.equal(b.o.open.size, 0);
});

test('xmas: the Worker routes /api/xmas/ here, and these test keys do not open the real mailbox', async () => {
  const env = { XMAS: { idFromName: () => assert.fail('no key, no object') } };
  for (const [p, key] of [['/g/state', PHONE], ['/mac/next', MAC]]) {
    const r = await worker.fetch(new Request(`https://halmic.com/api/xmas${p}`, { headers: { 'x-key': key } }), env, {});
    assert.deepEqual([r.status, await r.text(), r.headers.get('x-robots-tag')], [404, '', 'noindex']);
  }
});
