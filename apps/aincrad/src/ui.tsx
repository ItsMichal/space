import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { api, isSkip, ktok, money, put, setConfirmer, streamAi, type Estimate, type Msg } from './api'

// ---------------------------------------------------------------- data loading

export function useLoad<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(() => {
    if (!path) return
    api<T>(path).then(setData, (e) => setError(e.message))
  }, [path])
  useEffect(reload, [reload, ...deps])
  return { data, error, reload, setData }
}

export const Loading = ({ error }: { error?: string | null }) => (error ? <p className="err">{error}</p> : <p className="muted">Loading...</p>)

// ---------------------------------------------------------------- text with code blocks

export function Text({ text }: { text: string }) {
  const parts = text.split(/```(?:[a-zA-Z]*)\n?([\s\S]*?)(?:```|$)/g)
  return (
    <div>
      {parts.map((p, i) =>
        i % 2 ? (
          <pre key={i}>{p}</pre>
        ) : (
          <div key={i} style={{ whiteSpace: 'pre-wrap' }}>
            {p}
          </div>
        ),
      )}
    </div>
  )
}

// ---------------------------------------------------------------- model choice (per session)

export function ModelPicker({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 'auto' }} title="Model for this session">
      <option value="claude-haiku-5-5">Haiku 5.5 (cheapest)</option>
      <option value="claude-sonnet-5-5">Sonnet 5.5</option>
      <option value="claude-opus-5-5">Opus 5.5</option>
    </select>
  )
}

export function useDefaultModel() {
  const [model, setModel] = useState('claude-sonnet-5-5')
  useEffect(() => {
    api('settings').then((s) => setModel(s.model)).catch(() => {})
  }, [])
  return [model, setModel] as const
}

// ---------------------------------------------------------------- timer

export function useTimer(minutes: number, running: boolean) {
  const [left, setLeft] = useState(minutes * 60)
  useEffect(() => setLeft(minutes * 60), [minutes])
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setLeft((s) => s - 1), 1000)
    return () => clearInterval(id)
  }, [running])
  return left
}

export function Timer({ left }: { left: number }) {
  const neg = left < 0
  const a = Math.abs(left)
  const s = `${neg ? '-' : ''}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`
  return <span className={`timer ${neg ? 'over' : left < 300 ? 'low' : ''}`}>{s}</span>
}

// ---------------------------------------------------------------- Monaco editor (loaded from jsdelivr on first use)

const MONACO = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min'
let monacoReady: Promise<any> | null = null

function loadMonaco(): Promise<any> {
  if (monacoReady) return monacoReady
  monacoReady = new Promise((resolve, reject) => {
    const w = window as any
    w.MonacoEnvironment = {
      getWorkerUrl: () =>
        `data:text/javascript;charset=utf-8,${encodeURIComponent(`self.MonacoEnvironment={baseUrl:'${MONACO}/'};importScripts('${MONACO}/vs/base/worker/workerMain.js');`)}`,
    }
    const s = document.createElement('script')
    s.src = `${MONACO}/vs/loader.js`
    s.onload = () => {
      w.require.config({ paths: { vs: `${MONACO}/vs` } })
      w.require(['vs/editor/editor.main'], () => resolve(w.monaco))
    }
    s.onerror = () => reject(new Error('Could not load the Monaco editor'))
    document.head.appendChild(s)
  })
  return monacoReady
}

export function CodeEditor({ value, onChange, language, readOnly = false, height }: { value: string; onChange?: (v: string) => void; language: string; readOnly?: boolean; height?: number }) {
  const el = useRef<HTMLDivElement>(null)
  const ed = useRef<any>(null)
  const [fallback, setFallback] = useState(false)
  const cb = useRef(onChange)
  cb.current = onChange

  useEffect(() => {
    let disposed = false
    loadMonaco().then(
      (monaco) => {
        if (disposed || !el.current) return
        // Same palette as the page (AoC's): dark well, grey text, green cursor.
        monaco.editor.defineTheme('aincrad', {
          base: 'vs-dark',
          inherit: true,
          rules: [],
          colors: {
            'editor.background': '#10101a',
            'editor.foreground': '#cccccc',
            'editorLineNumber.foreground': '#666666',
            'editorLineNumber.activeForeground': '#cccccc',
            'editorCursor.foreground': '#00cc00',
            'editor.selectionBackground': '#33335a',
            'editor.lineHighlightBackground': '#16162e',
            'editorWidget.background': '#0f0f23',
          },
        })
        ed.current = monaco.editor.create(el.current, {
          value,
          language,
          theme: 'aincrad',
          fontFamily: "'Source Code Pro', ui-monospace, Menlo, monospace",
          readOnly,
          minimap: { enabled: false },
          fontSize: 14,
          automaticLayout: true,
          scrollBeyondLastLine: false,
          tabSize: language === 'python' ? 4 : 2,
          // A classic round is no-AI: no inline suggestions beyond basic word completion.
          inlineSuggest: { enabled: false },
        })
        ed.current.onDidChangeModelContent(() => cb.current?.(ed.current.getValue()))
      },
      () => setFallback(true),
    )
    return () => {
      disposed = true
      ed.current?.dispose()
      ed.current = null
    }
  }, [])

  useEffect(() => {
    if (ed.current && ed.current.getValue() !== value) ed.current.setValue(value)
  }, [value])
  useEffect(() => {
    const m = ed.current?.getModel()
    if (m) (window as any).monaco.editor.setModelLanguage(m, language)
  }, [language])

  if (fallback)
    return <textarea className="mono" value={value} readOnly={readOnly} onChange={(e) => onChange?.(e.target.value)} style={{ height: height ?? 420, width: '100%' }} spellCheck={false} />
  return <div ref={el} className="editor" style={height ? { height } : undefined} />
}

// ---------------------------------------------------------------- streaming chat

export type ChatProps = {
  mode: string
  attemptId?: number
  problemId?: string
  model: string
  extra?: Record<string, unknown>
  placeholder?: string
  /** Called before each send to attach context (current code, diagram) to the user's text. */
  decorate?: (text: string) => string
  justTellMe?: boolean
  onTurn?: (m: Msg[]) => void
  starter?: string
  initial?: Msg[]
}

export function Chat({ mode, attemptId, problemId, model, extra, placeholder, decorate, justTellMe, onTurn, starter, initial }: ChatProps) {
  const [msgs, setMsgs] = useState<Msg[]>(initial ?? [])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    logRef.current?.scrollTo(0, logRef.current.scrollHeight)
  }, [msgs])

  async function send(raw: string) {
    if (!raw.trim() || busy) return
    const content = decorate ? decorate(raw) : raw
    const shown: Msg[] = [...msgs, { role: 'user', content: raw }]
    const wire: Msg[] = [...msgs, { role: 'user', content }]
    setMsgs([...shown, { role: 'assistant', content: '' }])
    setDraft('')
    setBusy(true)
    setErr(null)
    let reply = ''
    try {
      await streamAi({ mode, messages: wire, attempt_id: attemptId, problem_id: problemId, model, ...extra }, (t) => {
        reply += t
        setMsgs([...shown, { role: 'assistant', content: reply }])
      })
      const final: Msg[] = [...shown, { role: 'assistant', content: reply }]
      onTurn?.(final)
    } catch (e: any) {
      if (isSkip(e)) {
        // Skipped at the cost prompt: nothing was sent, so put the text back.
        setMsgs(msgs)
        setDraft(raw)
        return
      }
      setErr(e.message)
      setMsgs(reply ? [...shown, { role: 'assistant', content: reply }] : shown)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="chat">
      <div className="log" ref={logRef}>
        {msgs.length === 0 && starter && (
          <button onClick={() => send(starter)} disabled={busy}>
            {starter}
          </button>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            <div className="who">{m.role === 'user' ? 'You' : 'AI'}</div>
            {m.content ? <Text text={m.content} /> : <span className="muted">...</span>}
          </div>
        ))}
      </div>
      {err && <p className="err small">{err}</p>}
      <textarea
        value={draft}
        placeholder={placeholder || 'Type and press Enter (Shift+Enter for a new line)'}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            send(draft)
          }
        }}
        rows={3}
      />
      <div className="row">
        <button className="primary" onClick={() => send(draft)} disabled={busy || !draft.trim()}>
          {busy ? 'Thinking...' : 'Send'}
        </button>
        {justTellMe && (
          <button onClick={() => send(`${draft.trim() ? draft.trim() + '\n' : ''}[JUST TELL ME]`)} disabled={busy} title="Counts as help: this attempt is no longer independent">
            Just tell me
          </button>
        )}
        <Mic onText={(t) => setDraft((d) => (d ? d + ' ' : '') + t)} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- one-shot AI call (grading, cram plans)

export function useAiCall() {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<any>(null)
  async function run(body: Parameters<typeof streamAi>[0]) {
    setText('')
    setErr(null)
    setDone(null)
    setBusy(true)
    let acc = ''
    try {
      const d = await streamAi(body, (t) => {
        acc += t
        setText(acc)
      })
      setDone(d)
      return d
    } catch (e: any) {
      if (!isSkip(e)) setErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  return { text, busy, err, done, run }
}

export function GradeView({ text, busy, err, done, attemptId }: { text: string; busy: boolean; err: string | null; done: any; attemptId?: number }) {
  if (!text && !busy && !err) return null
  const g = done?.grade
  const visible = text.replace(/```json[\s\S]*?(```|$)\s*$/, '').trim()
  return (
    <div className="card">
      <h2>Grade {busy && <span className="muted small">(writing...)</span>}</h2>
      {g && (
        <div style={{ marginBottom: 10 }}>
          <span className={`pill ${g.result === 'pass' ? 'good' : g.result === 'fail' ? 'bad' : 'warn'}`}>{g.result}</span>
          {Object.entries(g.scores || {}).map(([k, v]) => (
            <span key={k} className="pill">
              {k.replace(/_/g, ' ')}: {String(v)}/4
            </span>
          ))}
          <p style={{ marginTop: 8 }}>{g.summary}</p>
          {g.next && <p className="small muted">Next: {g.next}</p>}
          {done?.progress?.changes?.map((c: any) => (
            <p key={c.skill} className="small">
              {c.skill}: level {c.from} to {c.to} ({c.passes} independent passes, {c.cold_passes} cold toward the next level)
            </p>
          ))}
          {done?.progress && !done.progress.independent && <p className="small warn">help used: no level credit</p>}
        </div>
      )}
      {done && !g && <p className="err small">no verdict returned; grade again</p>}
      <Text text={visible} />
      {err && <p className="err">{err}</p>}
      {done && (
        <p className="small muted">
          grading cost {money(done.cost || 0)}
          {attemptId ? (
            <>
              {' · '}
              <a href={`#/log/${attemptId}`}>full log and AI analysis</a>
            </>
          ) : null}
        </p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- speech to text (browser)

export function Mic({ onText }: { onText: (t: string) => void }) {
  const [on, setOn] = useState(false)
  const rec = useRef<any>(null)
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  if (!SR) return null
  const toggle = () => {
    if (on) {
      rec.current?.stop()
      return
    }
    const r = new SR()
    r.continuous = true
    r.interimResults = false
    r.lang = 'en-US'
    r.onresult = (e: any) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onText(e.results[i][0].transcript.trim())
    }
    r.onend = () => setOn(false)
    r.onerror = () => setOn(false)
    rec.current = r
    r.start()
    setOn(true)
  }
  return (
    <button onClick={toggle} title="Speech to text (browser)">
      {on ? 'Stop mic' : 'Dictate'}
    </button>
  )
}

// ---------------------------------------------------------------- attempts

export async function saveAttempt(id: number | undefined, body: Record<string, unknown>) {
  if (id) return put(`attempts/${id}`, body)
}

export function Section({ title, children, right }: { title: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 8 }}>
        <h2 className="grow" style={{ margin: 0 }}>
          {title}
        </h2>
        {right}
      </div>
      {children}
    </div>
  )
}

export const ago = (iso?: string | null) => {
  if (!iso) return ''
  const d = (Date.now() - Date.parse(iso)) / 86400000
  if (d < -1) return `in ${Math.round(-d)}d`
  if (d < 1 && d > -1) return 'today'
  return `${Math.round(d)}d ago`
}

// ---------------------------------------------------------------- cost prompt before every AI call

const MODEL_NAMES: Record<string, string> = { 'claude-haiku-5-5': 'Haiku 5.5', 'claude-sonnet-5-5': 'Sonnet 5.5', 'claude-opus-5-5': 'Opus 5.5' }
export const modelName = (id: string) => MODEL_NAMES[id] || id

/**
 * Mounted once in App. streamAi asks it before each call: it shows the estimate and waits for Send or Skip
 * (Enter or Esc). Calls asked while one is showing wait their turn.
 */
export function CostGate() {
  const [queue, setQueue] = useState<{ est: Estimate; answer: (ok: boolean) => void }[]>([])
  useEffect(() => {
    setConfirmer((est) => new Promise<boolean>((answer) => setQueue((q) => [...q, { est, answer }])))
    return () => setConfirmer(null)
  }, [])
  const cur = queue[0]
  const decide = useCallback(
    (ok: boolean) => {
      if (!cur) return
      cur.answer(ok)
      setQueue((q) => q.slice(1))
    },
    [cur],
  )
  useEffect(() => {
    if (!cur) return
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') decide(false)
      if (e.key === 'Enter' && !e.shiftKey && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault()
        decide(true)
      }
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [cur, decide])
  if (!cur) return null
  const e = cur.est
  return (
    <div className="costgate" role="dialog" aria-label="AI call cost">
      <div className="grow">
        <div>
          <span className="hot">{e.mode}</span> on {modelName(e.model)}: {e.counted ? '' : '~'}
          {ktok(e.input_tokens)} in{e.cache_read_tokens ? ` (${ktok(e.cache_read_tokens)} cached)` : ''} + ~{ktok(e.output_tokens)} out ≈ <span className="star">{money(e.cost)}</span>
        </div>
        <div className="muted small">
          worst case {money(e.cost_max)} ({ktok(e.max_output_tokens)} out) · output {e.output_basis}
          {e.spent_attempt !== null ? ` · this round ${money(e.spent_attempt)}` : ''} · this month {money(e.spent_month)}
          {queue.length > 1 ? ` · ${queue.length - 1} more waiting` : ''}
        </div>
      </div>
      <button className="primary" onClick={() => decide(true)} autoFocus>
        Send
      </button>
      <button onClick={() => decide(false)}>Skip</button>
    </div>
  )
}
