// @ts-check
// Cloudflare Access JWT verification. Access sits in front of the hostname; this is the second lock, so a request that
// reaches the Worker some other way (no Access token, a forged one, another user) still gets a 403.
// Fails closed: if ACCESS_TEAM_DOMAIN, ACCESS_AUD or OWNER_EMAIL is not set, nothing gets in.

const JWKS_TTL_MS = 10 * 60 * 1000
/** @type {Map<string, { at: number, keys: any[] }>} */
const jwksCache = new Map()

const b64urlBytes = (s) => {
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : ''
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad)
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}
const b64urlJson = (s) => JSON.parse(new TextDecoder().decode(b64urlBytes(s)))

/** "myteam" or "myteam.cloudflareaccess.com" or a full URL -> "https://myteam.cloudflareaccess.com" */
export function teamOrigin(team) {
  let t = String(team || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  if (!t) return ''
  if (!t.includes('.')) t += '.cloudflareaccess.com'
  return `https://${t}`
}

/** Read the token from the header Access adds, or the CF_Authorization cookie. */
export function tokenFrom(request) {
  const h = request.headers.get('Cf-Access-Jwt-Assertion')
  if (h) return h
  const cookie = request.headers.get('Cookie') || ''
  const m = cookie.match(/(?:^|;\s*)CF_Authorization=([^;]+)/)
  return m ? m[1] : ''
}

async function keysFor(origin, fetcher, force = false) {
  const hit = jwksCache.get(origin)
  if (hit && !force && Date.now() - hit.at < JWKS_TTL_MS) return hit.keys
  const res = await fetcher(`${origin}/cdn-cgi/access/certs`)
  if (!res.ok) throw new Error(`certs fetch failed: ${res.status}`)
  const body = await res.json()
  const keys = body.keys || []
  jwksCache.set(origin, { at: Date.now(), keys })
  return keys
}

/**
 * Verify an Access JWT. Returns { ok: true, email } or { ok: false, why }.
 * @param {string} token
 * @param {{ team: string, aud: string, email: string, now?: number, fetcher?: typeof fetch }} cfg
 */
export async function verifyAccessJwt(token, cfg) {
  const origin = teamOrigin(cfg.team)
  if (!origin || !cfg.aud || !cfg.email) return { ok: false, why: 'access not configured' }
  if (!token) return { ok: false, why: 'missing token' }
  const parts = token.split('.')
  if (parts.length !== 3) return { ok: false, why: 'malformed token' }
  let header, payload
  try {
    header = b64urlJson(parts[0])
    payload = b64urlJson(parts[1])
  } catch {
    return { ok: false, why: 'malformed token' }
  }
  if (header.alg !== 'RS256') return { ok: false, why: 'unexpected alg' }
  const fetcher = cfg.fetcher || fetch
  let keys = await keysFor(origin, fetcher)
  let jwk = keys.find((k) => k.kid === header.kid)
  if (!jwk) {
    keys = await keysFor(origin, fetcher, true) // key rotation
    jwk = keys.find((k) => k.kid === header.kid)
  }
  if (!jwk) return { ok: false, why: 'unknown key' }
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), signed)
  if (!valid) return { ok: false, why: 'bad signature' }
  const now = Math.floor((cfg.now ?? Date.now()) / 1000)
  const skew = 60
  if (typeof payload.exp !== 'number' || payload.exp < now - skew) return { ok: false, why: 'expired' }
  if (typeof payload.nbf === 'number' && payload.nbf > now + skew) return { ok: false, why: 'not yet valid' }
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  if (!auds.includes(cfg.aud)) return { ok: false, why: 'wrong audience' }
  if (payload.iss !== origin) return { ok: false, why: 'wrong issuer' }
  const email = String(payload.email || '').toLowerCase()
  if (!email || email !== String(cfg.email).trim().toLowerCase()) return { ok: false, why: 'not the owner' }
  return { ok: true, email }
}
