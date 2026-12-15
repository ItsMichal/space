// @ts-check
// Dollar cost of a call from its token counts. Anthropic first-party list prices per million tokens, as of 2026-11.
// Output includes thinking tokens, which are billed as output. Update this table when prices change.

// `read` is the cache-read multiple of the input price; cache writes (5-minute TTL) cost 1.25x.
/** @type {Record<string, { in: number, out: number, read: number, longIn?: number, longOut?: number, longOver?: number }>} */
export const PRICES = {
  'claude-opus-5-5': { in: 4, out: 20, read: 0.05 },
  'claude-sonnet-5-5': { in: 2, out: 10, read: 0.05 },
  // Haiku 5.5 costs more once a prompt passes 100K input tokens.
  'claude-haiku-5-5': { in: 0.1, out: 0.5, read: 0.1, longIn: 0.5, longOut: 2.5, longOver: 100_000 },
}
export const CACHE_WRITE = 1.25

/**
 * @param {string} model
 * @param {number} input uncached input tokens
 * @param {number} output output tokens, thinking included
 * @param {number} [cacheWrite] tokens written to the cache
 * @param {number} [cacheRead] tokens read from the cache
 */
export function costOf(model, input, output, cacheWrite = 0, cacheRead = 0) {
  const p = PRICES[model]
  if (!p) return 0
  const long = p.longOver !== undefined && input + cacheWrite + cacheRead > p.longOver
  const pin = long ? p.longIn ?? p.in : p.in
  const pout = long ? p.longOut ?? p.out : p.out
  return (input * pin + cacheWrite * pin * CACHE_WRITE + cacheRead * pin * p.read + output * pout) / 1_000_000
}

/** Chat modes resend a growing conversation every turn, so they cache it. One-shot calls would only pay the write. */
export const CACHED_MODES = new Set(['tutor', 'interviewer-classic', 'assistant', 'interviewer-design', 'interviewer-behavioral'])
/** Below this many prompt tokens the API does not cache (Claude 5.5 models). */
export const CACHE_MIN = 512
/** The default cache entry lives 5 minutes after its last use. */
export const CACHE_TTL_MS = 5 * 60 * 1000

/** Typical reply size per mode (tokens, thinking included) when there is no history yet to average. */
export const TYPICAL_OUT = {
  tutor: 900,
  'interviewer-classic': 700,
  assistant: 1500,
  'interviewer-design': 900,
  'interviewer-behavioral': 700,
  cram: 4000,
  analyze: 1500,
}
export const typicalOut = (/** @type {string} */ mode) => TYPICAL_OUT[/** @type {keyof typeof TYPICAL_OUT} */ (mode)] ?? (mode.startsWith('grade-') ? 4000 : 1000)

/** Rough token count when the counting endpoint is unavailable: about 4 characters per token. */
export const roughTokens = (/** @type {string} */ text) => Math.ceil(text.length / 4)
