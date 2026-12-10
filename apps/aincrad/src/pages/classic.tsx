import { useState } from 'react'
import { post, put } from '../api'
import { runVariant, starter, type Lang, type RunResult } from '../runner/run'
import { Chat, CodeEditor, GradeView, Loading, Mic, ModelPicker, Section, Timer, useAiCall, useDefaultModel, useLoad, useTimer } from '../ui'
import { TestResults, fmtMins, show, useAutosave } from './round'

export function Classic({ id }: { id: string }) {
  const { data: p, error } = useLoad<any>(`problems/${id}`)
  const [model, setModel] = useDefaultModel()
  const [lang, setLang] = useState<Lang>('python')
  const [minutes, setMinutes] = useState(45)
  const [attempt, setAttempt] = useState<any>(null)
  const [code, setCode] = useState('')
  const [narration, setNarration] = useState('')
  const [result, setResult] = useState<RunResult | null>(null)
  const [running, setRunning] = useState(false)
  const grade = useAiCall()
  const left = useTimer(minutes, !!attempt && !grade.done)
  const saved = useAutosave(attempt?.id, { code, narration, language: lang })

  if (!p) return <Loading error={error} />
  const v = p.data?.variant
  if (!v) return <p>This problem has no runnable variant. <a href={`#/tutor?problem=${id}`}>Use the tutor instead.</a></p>

  async function start() {
    setCode(starter(lang, v))
    setAttempt(await post('attempts', { mode: 'classic', problem_id: id, model, language: lang }))
  }
  async function run() {
    setRunning(true)
    setResult(await runVariant(lang, code, v))
    setRunning(false)
  }
  async function submit() {
    setRunning(true)
    const r = await runVariant(lang, code, v)
    setResult(r)
    setRunning(false)
    const tests = r.type === 'result' ? { passed: r.passed, total: r.total, hidden_failed: r.hidden?.filter((h) => !h.pass).length } : { error: r.error }
    const a = await put(`attempts/${attempt.id}`, { code, narration, language: lang, tests })
    const used = minutes * 60 - left
    await grade.run({
      mode: 'grade-classic',
      attempt_id: attempt.id,
      model,
      messages: [
        {
          role: 'user',
          content: `Language: ${lang}\nTime used: ${fmtMins(used)} of ${minutes}m\nHints used: ${a.hints}\nTest results (browser-run): ${show(tests)}\n\nNarration:\n${narration || '(none)'}\n\nFinal code:\n\`\`\`\n${code}\n\`\`\``,
        },
      ],
    })
  }

  return (
    <div>
      <div className="row">
        <h1 className="grow">{p.title}</h1>
        {attempt && <Timer left={left} />}
        <ModelPicker value={model} onChange={setModel} />
      </div>
      <p className="muted small">
        Classic round: no AI help. Talk through your approach in the narration box first (or dictate), then code. Hidden tests run in your browser; the grader sees your code, results and narration.
      </p>
      <div className="split">
        <div>
          <Section title="Task">
            <p>{v.prompt}</p>
            <p className="small">
              <code>{v.kind === 'class' ? `class ${v.className}: ${v.methods.join(', ')}` : `${v.fn}(${v.params.join(', ')})`}</code>
            </p>
            {v.examples.map((e: any, i: number) => (
              <pre key={i} className="small">
                {e.ops ? `ops ${show(e.ops)}\n-> ${show(e.out)}` : `${v.fn}(${e.args.map(show).join(', ')})\n-> ${show(e.out)}`}
              </pre>
            ))}
          </Section>
          {!attempt ? (
            <Section title="Set up">
              <div className="row">
                <label>
                  Language
                  <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
                    <option value="python">Python</option>
                    <option value="javascript">JavaScript</option>
                    <option value="typescript">TypeScript</option>
                  </select>
                </label>
                <label>
                  Minutes
                  <input type="number" value={minutes} min={5} max={90} onChange={(e) => setMinutes(Number(e.target.value) || 45)} />
                </label>
              </div>
              <button className="primary" onClick={start}>
                Start the clock
              </button>
            </Section>
          ) : (
            <>
              <CodeEditor value={code} onChange={setCode} language={lang} />
              <div className="row" style={{ margin: '10px 0' }}>
                <button onClick={run} disabled={running}>
                  {running ? 'Running...' : 'Run tests'}
                </button>
                <button className="primary" onClick={submit} disabled={running || grade.busy || !!grade.done}>
                  Submit for grading
                </button>
                <span className="small muted">{saved ? `saved ${saved}` : ''}</span>
              </div>
              <Section title="Results">
                <TestResults r={result} />
                {!result && <p className="muted small">Run the tests to see them here. Python loads Pyodide on the first run (a few seconds).</p>}
              </Section>
            </>
          )}
        </div>
        {attempt && (
          <div>
            <Section title="Narrate your thinking">
              <textarea value={narration} onChange={(e) => setNarration(e.target.value)} rows={6} placeholder="Clarify, state the approach and complexity before coding, then talk through tests." />
              <Mic onText={(t) => setNarration((n) => (n ? n + ' ' : '') + t)} />
            </Section>
            <Section title="Interviewer">
              <Chat mode="interviewer-classic" attemptId={attempt.id} model={model} placeholder="Ask a clarifying question" justTellMe />
            </Section>
          </div>
        )}
      </div>
      <GradeView {...grade} />
    </div>
  )
}
