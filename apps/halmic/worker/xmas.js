// The Christmas game's mailbox (/marcin-xmas/). The game runs on a Mac nobody can reach from outside, so the phone's calls wait here until the
// Mac asks for them, and the Mac posts its answers back. One Durable Object, memory only: nothing is stored or logged.
//
//   phone  GET|POST /api/xmas/g/<path>       -> the Mac's answer; 503 when the Mac is away or does not answer in time
//   admin  GET|POST /api/xmas/a/<path>       -> the same, for the admin page (marcin-xmas/admin/); the Mac sees X-Admin: 1, which a phone cannot send
//   Mac    GET  /api/xmas/mac/next           long-poll (<= 20 s) -> 204, or 200 with X-Id, X-Method, X-Path and the phone's body
//   Mac    POST /api/xmas/mac/answer/<id>    X-Code, Content-Type and the body -> 204 (also when nobody waits for it any more)
//
// One poll at a time: a newer one replaces an older one, whose connection may be dead. For the same reason a request that was collected but
// not answered within AGAIN_MS is handed out again with the same X-Id, so the Mac's handlers must be safe to repeat.
// Keys (X-Key): the Mac's is 64 hex digits, the phone's and the admin's come from it, and only hashes of those two are here, so none can be read from this file.
const ROOM = 'baa072ee8ac30b9fe70416d9a63930816b681061245c97bd1a1b531b59a58e3a';
const ADMIN = '26f5e49b96054f4edd11004422c7a0432ea1543b2a124c65513f22c69d0f0626';
const TIMES = { poll: 20000, again: 8000, answer: 45000, away: 30000 };
const MAX_BODY = 1 << 20, MAX_OPEN = 40;

const reply = (status, body = null, headers = {}) =>
  new Response(body, { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff', ...headers } });
const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const phoneKey = async (macKey) => (await hash(`xmas-phone:${macKey}`)).slice(0, 20);
export const adminKey = async (macKey) => (await hash(`xmas-admin:${macKey}`)).slice(0, 32);
export const roomOf = (key) => hash(`xmas-room:${key}`);

// The whole body, or null as soon as it is over the limit.
async function bytes(request) {
  const parts = [];
  let size = 0;
  for (const r = request.body?.getReader(); r; ) {
    const { done, value } = await r.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) { await r.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return all;
}

export class Xmas {
  constructor(_state, _env, times = {}) {
    this.t = { ...TIMES, ...times };
    this.open = new Map();   // id -> { id, method, path, body, out (collected, not answered yet), again (timer), done }, oldest first
    this.poll = null;        // answers the Mac's waiting poll
    this.seen = -Infinity;   // when the Mac last asked or answered
  }

  async fetch(request) {
    const path = new URL(request.url).pathname, body = new Uint8Array(await request.arrayBuffer());
    if (path.startsWith('/g/')) return this.ask(request.method, path.slice(2), body);
    if (path.startsWith('/a/')) return this.ask(request.method, path.slice(2), body, true);
    this.seen = Date.now();
    if (path === '/mac/next') return this.next();
    this.open.get(path.slice('/mac/answer/'.length))?.done(this.answer(request.headers, body));
    return reply(204);
  }

  // The phone's side: wait until the Mac has answered.
  ask(method, path, body, admin = false) {
    if (Date.now() - this.seen > this.t.away || this.open.size >= MAX_OPEN) return reply(503);
    return new Promise((resolve) => {
      const q = { id: crypto.randomUUID(), method, path, body, admin, out: false };
      const late = setTimeout(() => q.done(reply(503)), this.t.answer);
      q.done = (r) => { clearTimeout(late); clearTimeout(q.again); this.open.delete(q.id); resolve(r); };
      this.open.set(q.id, q);
      this.hand();
    });
  }

  // The Mac's side: the next request, or 204 when none comes.
  next() {
    this.poll?.(reply(204));
    return new Promise((resolve) => {
      const end = setTimeout(() => this.poll(reply(204)), this.t.poll);
      this.poll = (r) => { clearTimeout(end); this.poll = null; resolve(r); };
      this.hand();
    });
  }

  hand() {
    const q = this.poll && [...this.open.values()].find((x) => !x.out);
    if (!q) return;
    q.out = true;
    q.again = setTimeout(() => { q.out = false; this.hand(); }, this.t.again);
    this.poll(reply(200, q.body, { 'content-type': 'application/octet-stream', 'x-id': q.id, 'x-method': q.method, 'x-path': q.path, ...(q.admin ? { 'x-admin': '1' } : {}) }));
  }

  answer(headers, body) {
    const code = Number(headers.get('x-code'));
    if (!Number.isInteger(code) || code < 200 || code > 599) return reply(502);
    return reply(code, [204, 205, 304].includes(code) ? null : body, { 'content-type': headers.get('content-type') ?? 'application/octet-stream' });
  }
}

// /api/xmas/*: anything without the right key looks like it is not there.
export async function xmas(request, env, room = ROOM, adminRoom = ADMIN) {
  const path = new URL(request.url).pathname.slice('/api/xmas'.length), key = request.headers.get('x-key') ?? '';
  const phone = path.startsWith('/g/') && ['GET', 'POST'].includes(request.method) && /^[0-9a-f]{20}$/.test(key);
  const admin = path.startsWith('/a/') && ['GET', 'POST'].includes(request.method) && /^[0-9a-f]{32}$/.test(key);
  const mac = ((path === '/mac/next' && request.method === 'GET') || (/^\/mac\/answer\/[0-9a-f-]{36}$/.test(path) && request.method === 'POST')) && /^[0-9a-f]{64}$/.test(key);
  if (!(phone || admin || mac) || (await roomOf(mac ? await phoneKey(key) : key)) !== (admin ? adminRoom : room)) return reply(404);
  const body = await bytes(request);
  if (!body) return reply(413);
  const headers = {};
  for (const h of mac ? ['x-code', 'content-type'] : []) if (request.headers.has(h)) headers[h] = request.headers.get(h);
  try {
    return await env.XMAS.get(env.XMAS.idFromName('game')).fetch(`https://xmas${path}`, { method: request.method, headers, body: request.method === 'GET' ? undefined : body });
  } catch {
    return reply(503);   // the object restarted (a deploy); both sides try again
  }
}
