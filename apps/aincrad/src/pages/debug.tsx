import { useState } from 'react'
import { post, put } from '../api'
import { runCodebase, type RunResult } from '../runner/run'
import { CodeEditor, GradeView, Loading, ModelPicker, Section, Timer, useAiCall, useDefaultModel, useLoad, useTimer } from '../ui'
import { fmtMins, useAutosave } from './round'

function DebugList() {
  const { data, error } = useLoad<any[]>('problems?kind=debug')
  if (!data) return <Loading error={error} />
  return (
    <div>
      <h1>Code comprehension</h1>
      <p className="muted">
        Google-style round: a small codebase you have never seen, with a planted bug or performance problem. Read it, find the root cause, explain it, fix it. These codebases are original to
        Aincrad.
      </p>
      {data.map((p) => (
        <Section key={p.id} title={<a href={`#/debug/${p.id}`}>{p.title}</a>} right={<a className="btn" href={`#/debug/${p.id}`}>Start</a>}>
          <p className="small">{p.summary}</p>
          {p.patterns.map((x: string) => <span key={x} className="pill">{x}</span>)}
        </Section>
      ))}
    </div>
  )
}

export function Debug({ id }: { id?: string }) {
  if (!id) return <DebugList />
  return <DebugRound id={id} />
}

function DebugRound({ id }: { id: string }) {
  const { data: p, error } = useLoad<any>(`problems/${id}`)
  const [model, setModel] = useDefaultModel()
  const [attempt, setAttempt] = useState<any>(null)
  const [files, setFiles] = useState<Record<string, string>>({})
  const [tab, setTab] = useState('')
  const [explain, setExplain] = useState('')
  const [result, setResult] = useState<RunResult | null>(null)
  const grade = useAiCall()
  const left = useTimer(45, !!attempt && !grade.done)
  useAutosave(attempt?.id, { code: JSON.stringify(files), narration: explain })

  if (!p) return <Loading error={error} />
  const orig: Record<string, string> = p.data?.files || {}

  async function start() {
    setFiles({ ...orig })
    setTab(Object.keys(orig).find((f) => f !== 'tests.js') || 'tests.js')
    setAttempt(await post('attempts', { mode: 'debug', problem_id: id, model, language: 'javascript' }))
  }
  async function run() {
    setResult(await runCodebase(files))
  }
  async function submit() {
    const r = await runCodebase(files)
    setResult(r)
    const tests = r.type === 'result' ? r.results : { error: r.error }
    await put(`attempts/${attempt.id}`, { code: JSON.stringify(files), narration: explain, tests })
    const changed = Object.keys(files).filter((f) => files[f] !== orig[f])
    await grade.run({
      mode: 'grade-debug',
      attempt_id: attempt.id,
      model,
      messages: [
        {
          role: 'user',
          content: `Time used: ${fmtMins(45 * 60 - left)} of 45m\n\nExplanation:\n${explain || '(none)'}\n\nTest results: ${JSON.stringify(tests)}\n\nChanged files:\n${changed
            .map((f) => `--- ${f} (original)\n${orig[f]}\n--- ${f} (edited)\n${files[f]}`)
            .join('\n\n') || '(no files changed)'}`,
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
      <Section title="Report">
        <p>{p.summary}</p>
      </Section>
      {!attempt ? (
        <button className="primary" onClick={start}>
          Open the codebase (45 minutes)
        </button>
      ) : (
        <div className="split">
          <div>
            <div className="row" style={{ marginBottom: 6 }}>
              {Object.keys(files).map((f) => (
                <button key={f} className={f === tab ? 'primary' : ''} onClick={() => setTab(f)}>
                  {f}
                  {files[f] !== orig[f] ? ' *' : ''}
                </button>
              ))}
            </div>
            <CodeEditor key={tab} value={files[tab] ?? ''} onChange={(v) => setFiles((fs) => ({ ...fs, [tab]: v }))} language="javascript" />
            <div className="row" style={{ margin: '10px 0' }}>
              <button onClick={run}>Run tests.js</button>
              <button onClick={() => setFiles((fs) => ({ ...fs, [tab]: orig[tab] }))}>Reset this file</button>
              <button className="primary" onClick={submit} disabled={grade.busy || !!grade.done}>
                Submit for grading
              </button>
            </div>
            <Section title="Test output">
              {!result && <p className="muted small">Run the tests to see which fail.</p>}
              {result?.type !== 'result' && result && <p className="err">{result.error}</p>}
              {result?.results?.map((t: any) => (
                <div key={t.name} className="small">
                  <span className={t.pass ? 'ok' : 'err'}>{t.pass ? 'pass' : 'fail'}</span> {t.name} <span className="muted">{Math.round(t.ms)}ms</span>
                  {t.error && <span className="err"> {t.error}</span>}
                </div>
              ))}
              {result?.logs?.length ? <pre>{result.logs.join('\n')}</pre> : null}
            </Section>
          </div>
          <Section title="Your explanation">
            <textarea rows={12} value={explain} onChange={(e) => setExplain(e.target.value)} placeholder="Root cause (file and line), why it produces the symptom, your fix, and any complexity notes." />
          </Section>
        </div>
      )}
      <GradeView {...grade} />
    </div>
  )
}
