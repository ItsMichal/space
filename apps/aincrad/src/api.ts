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
export type AiDone = { done: true; model: string; stop_reason: string; grade?: any; progress?: any; usage?: any }

/** POST /api/ai and stream the reply. onText gets each visible chunk. Resolves with the done event. */
export async function streamAi(
  body: { mode: string; messages: Msg[]; attempt_id?: number; problem_id?: string; model?: string; [k: string]: unknown },
  onText: (t: string) => void,
  signal?: AbortSignal,
): Promise<AiDone> {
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
