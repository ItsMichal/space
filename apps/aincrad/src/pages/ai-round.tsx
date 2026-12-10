import { useState } from 'react'
import { api, post, put } from '../api'
import { runVariant, starter, type Lang, type RunResult } from '../runner/run'
import { Chat, CodeEditor, GradeView, Loading, ModelPicker, Section, Text, Timer, useAiCall, useDefaultModel, useLoad, useTimer } from '../ui'
import { TestResults, fmtMins, show, useAutosave } from './round'

export function AiRound({ id }: { id: string }) {
  const { data: p, error } = useLoad<any>(`problems/${id}`)
  const [model, setModel] = useDefaultModel()
  const [lang, setLang] = useState<Lang>('typescript')
  const [attempt, setAttempt] = useState<any>(null)
  const [code, setCode] = useState('')
  const [notes, setNotes] = useState('')
  const [result, setResult] = useState<RunResult | null>(null)
  const [running, setRunning] = useState(false)
  const [log, setLog] = useState<any[] | null>(null)
  const grade = useAiCall()
  const left = useTimer(60, !!attempt && !grade.done)
  const saved = useAutosave(attempt?.id, { code, narration: notes, language: lang })

  if (!p) return <Loading error={error} />
  const v = p.data?.variant
  if (!v) return <p>This problem has no runnable variant.</p>

  async function start() {
    setCode(starter(lang, v))
    setAttempt(await post('attempts', { mode: 'ai', problem_id: id, model, language: lang }))
  }
  async function run() {
    setRunning(true)
    setResult(await runVariant(lang, code, v))
    setRunning(false)
  }
  const loadLog = async () => setLog(await api(`ai/log?attempt=${attempt.id}`))
  async function submit() {
    setRunning(true)
    const r = await runVariant(lang, code, v)
    setResult(r)
    setRunning(false)
    const tests = r.type === 'result' ? { passed: r.passed, total: r.total } : { error: r.error }
    await put(`attempts/${attempt.id}`, { code, narration: notes, language: lang, tests })
    const d = await grade.run({
      mode: 'grade-ai',
      attempt_id: attempt.id,
      model,
      messages: [
        {
          role: 'user',
          content: `Language: ${lang}\nTime used: ${fmtMins(3600 - left)} of 60m\nTest results (browser-run): ${show(tests)}\n\nCandidate's notes on how they verified the AI output:\n${notes || '(none)'}\n\nFinal code:\n\`\`\`\n${code}\n\`\`\``,
        },
      ],
    })
    if (d) loadLog()
  }

  return (
    <div>
      <div className="row">
        <h1 className="grow">AI-assisted: {p.title}</h1>
        {attempt && <Timer left={left} />}
        <ModelPicker value={model} onChange={setModel} />
      </div>
      <p className="muted small">
        Meta-style round: 60 minutes, an AI assistant you can prompt, graded on problem solving, code quality, verification and communication. Some assistant replies contain a deliberately
        planted bug. Test what it gives you; accepting a planted bug costs you the verification score. Every prompt and reply is logged.
      </p>
      {!attempt ? (
        <Section title="Set up">
          <p>{v.prompt}</p>
          <label style={{ maxWidth: 220 }}>
            Language
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              <option value="typescript">TypeScript</option>
              <option value="javascript">JavaScript</option>
              <option value="python">Python</option>
            </select>
          </label>
          <button className="primary" onClick={start}>
            Start 60 minutes
          </button>
        </Section>
      ) : (
        <div className="split">
          <div>
            <Section title="Task">
              <p>{v.prompt}</p>
              <p className="small">
                <code>{v.kind === 'class' ? `class ${v.className}: ${v.methods.join(', ')}` : `${v.fn}(${v.params.join(', ')})`}</code>
              </p>
            </Section>
            <CodeEditor value={code} onChange={setCode} language={lang} />
            <div className="row" style={{ margin: '10px 0' }}>
              <button onClick={run} disabled={running}>
                {running ? 'Running...' : 'Run tests'}
              </button>
              <button className="primary" onClick={submit} disabled={running || grade.busy || !!grade.done}>
                Submit for grading
              </button>
              <button onClick={loadLog}>Show AI log</button>
              <span className="small muted">{saved ? `saved ${saved}` : ''}</span>
            </div>
            <Section title="Results">
              <TestResults r={result} />
              {!result && <p className="muted small">No run yet.</p>}
            </Section>
            <Section title="Verification notes">
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What did you check in the AI's code, what did you reject and why?" />
            </Section>
          </div>
          <Section title="Assistant">
            <Chat
              mode="assistant"
              attemptId={attempt.id}
              model={model}
              extra={{ language: lang }}
              decorate={(t) => `${t}\n\n<current_code language="${lang}">\n${code}\n</current_code>`}
              placeholder="Prompt the assistant (your current code is attached)"
            />
          </Section>
        </div>
      )}
      <GradeView {...grade} />
      {log && (
        <Section title={`AI log (${log.length} calls)`}>
          {log.map((c) => (
            <div key={c.id} style={{ borderBottom: '1px solid var(--line)', padding: '8px 0' }}>
              <div className="small muted">
                {c.mode} · {c.model} · {c.input_tokens} in / {c.output_tokens} out · {c.created_at}
                {c.planted && <span className="pill bad">planted: {c.planted}</span>}
              </div>
              <details>
                <summary className="small">Prompt</summary>
                <Text text={c.prompt} />
              </details>
              <details>
                <summary className="small">Response</summary>
                <Text text={c.response} />
              </details>
            </div>
          ))}
        </Section>
      )}
    </div>
  )
}
