// Thin client for the Worker API. Same origin, so the Access cookie rides along on every call.

export async function api<T = any>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method: init?.method || (init?.body ? 'POST' : 'GET'),
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
    credentials: 'same-origin',
  })
  if (res.status === 403) throw new Error('Not signed in through Cloudflare Access (403). Reload the page to sign in again.')
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as any).error || `HTTP ${res.status}`)
  return data as T
}

export const put = <T = any>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body })
export const post = <T = any>(path: string, body: unknown) => api<T>(path, { method: 'POST', body })
export const del = (path: string) => api(path, { method: 'DELETE' })

export type Msg = { role: 'user' | 'assistant'; content: string }
export type AiDone = { done: true; model: string; stop_reason: string; grade?: any; progress?: any; usage?: any; cost?: number }
export type AiBody = { mode: string; messages: Msg[]; attempt_id?: number; problem_id?: string; model?: string; [k: string]: unknown }
export type Estimate = {
  mode: string
  model: string
  input_tokens: number
  cache_read_tokens: number
  counted: boolean
  output_tokens: number
  output_basis: string
  max_output_tokens: number
  cost: number
  cost_max: number
  spent_attempt: number | null
  spent_month: number
  confirm_over: number
}

/** Thrown when the user skips a call at the cost prompt. Callers treat it as a quiet no-op, not an error. */
export class SkipError extends Error {
  constructor() {
    super('skipped')
  }
}
export const isSkip = (e: unknown) => e instanceof SkipError

// The cost prompt is mounted once (CostGate in ui.tsx) and registers itself here.
let confirmer: ((e: Estimate) => Promise<boolean>) | null = null
export const setConfirmer = (f: typeof confirmer) => {
  confirmer = f
}

/**
 * Estimate the call (free: the Worker counts tokens, nothing is generated), then ask before sending unless the estimate
 * is under the "ask over" setting. A skip is logged on the attempt and throws SkipError.
 */
async function gate(body: AiBody) {
  const est = await api<Estimate>('ai/estimate', { body })
  if (est.cost < est.confirm_over && est.confirm_over > 0) return
  const ok = confirmer ? await confirmer(est) : true
  if (ok) return
  if (body.attempt_id) {
    const data = { mode: est.mode, model: est.model, input_tokens: est.input_tokens, output_tokens: est.output_tokens, cost: est.cost }
    await post(`attempts/${body.attempt_id}/events`, { type: 'ai-skipped', data }).catch(() => {})
  }
  throw new SkipError()
}

export const money = (d: number) => (d < 0.01 ? `$${d.toFixed(4)}` : `$${d.toFixed(2)}`)
export const ktok = (n: number) => (n < 1000 ? String(n) : `${(n / 1000).toFixed(1)}k`)

/** POST /api/ai and stream the reply. onText gets each visible chunk. Resolves with the done event. */
export async function streamAi(body: AiBody, onText: (t: string) => void, signal?: AbortSignal): Promise<AiDone> {
  await gate(body)
  const res = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}))
    throw new Error((data as any).error || `HTTP ${res.status}`)
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  let done: AiDone | null = null
  for (;;) {
    const { value, done: end } = await reader.read()
    if (end) break
    buf += value
    let i
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const line = buf.slice(0, i).trim()
      buf = buf.slice(i + 2)
      if (!line.startsWith('data:')) continue
      const ev = JSON.parse(line.slice(5))
      if (ev.error) throw new Error(ev.error)
      if (typeof ev.t === 'string') onText(ev.t)
      if (ev.done) done = ev
    }
  }
  if (!done) throw new Error('The stream ended early. Try again.')
  return done
}
