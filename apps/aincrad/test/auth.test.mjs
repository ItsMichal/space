import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verifyAccessJwt, teamOrigin, tokenFrom } from '../worker/auth.js'

const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1' }
const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
const fetcher = async (url) => {
  assert.equal(url, 'https://team.cloudflareaccess.com/cdn-cgi/access/certs')
  return new Response(JSON.stringify({ keys: [jwk] }))
}
const cfg = { team: 'team', aud: 'aud-1', email: 'owner@example.com', fetcher }
const now = Math.floor(Date.now() / 1000)
async function sign(payload, key = privateKey, kid = 'k1') {
  const head = enc({ alg: 'RS256', kid, typ: 'JWT' })
  const body = enc(payload)
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`))
  return `${head}.${body}.${Buffer.from(sig).toString('base64url')}`
}
const good = { aud: ['aud-1'], email: 'Owner@Example.com', iss: 'https://team.cloudflareaccess.com', exp: now + 600, iat: now }

test('accepts a valid owner token', async () => {
  assert.deepEqual(await verifyAccessJwt(await sign(good), cfg), { ok: true, email: 'owner@example.com' })
})
test('rejects a missing token, and everything when not configured', async () => {
  assert.equal((await verifyAccessJwt('', cfg)).ok, false)
  assert.equal((await verifyAccessJwt(await sign(good), { ...cfg, aud: '' })).why, 'access not configured')
})
test('rejects a forged signature', async () => {
  assert.equal((await verifyAccessJwt(await sign(good, other.privateKey), cfg)).why, 'bad signature')
})
test('rejects wrong audience, issuer, email, expiry', async () => {
  assert.equal((await verifyAccessJwt(await sign({ ...good, aud: ['x'] }), cfg)).why, 'wrong audience')
  assert.equal((await verifyAccessJwt(await sign({ ...good, iss: 'https://evil.cloudflareaccess.com' }), cfg)).why, 'wrong issuer')
  assert.equal((await verifyAccessJwt(await sign({ ...good, email: 'someone@else.com' }), cfg)).why, 'not the owner')
  assert.equal((await verifyAccessJwt(await sign({ ...good, exp: now - 3600 }), cfg)).why, 'expired')
})
test('team domain and token helpers', () => {
  assert.equal(teamOrigin('team'), 'https://team.cloudflareaccess.com')
  assert.equal(teamOrigin('https://team.cloudflareaccess.com/'), 'https://team.cloudflareaccess.com')
  assert.equal(tokenFrom(new Request('https://x', { headers: { Cookie: 'a=1; CF_Authorization=tok; b=2' } })), 'tok')
  assert.equal(tokenFrom(new Request('https://x', { headers: { 'Cf-Access-Jwt-Assertion': 'h' } })), 'h')
})
