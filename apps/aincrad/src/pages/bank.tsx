import { useState } from 'react'
import { post } from '../api'
import { go } from '../nav'
import { useLoad, Loading, Section, ago } from '../ui'

export const modeLinks = (p: any): [string, string][] => {
  if (p.kind === 'coding') return [['classic', 'Classic round'], ['ai', 'AI-assisted round'], ['tutor', 'Tutor me']]
  if (p.kind === 'debug') return [['debug', 'Debug round'], ['tutor', 'Tutor me']]
  if (p.kind === 'design') return [['design', 'Design round'], ['tutor', 'Tutor me']]
  return [['behavioral', 'Practice answer'], ['tutor', 'Tutor me']]
}
export const href = (mode: string, id: string) => (mode === 'tutor' ? `#/tutor?problem=${id}` : mode === 'behavioral' ? `#/behavioral?problem=${id}` : `#/${mode}/${id}`)

const conf = (c: string) => <span className={`pill ${c === 'high' ? 'good' : c === 'low' ? 'warn' : ''}`}>confidence: {c}</span>

export function Bank({ q }: { q: URLSearchParams }) {
  const kind = q.get('kind') || ''
  const mode = q.get('mode') || ''
  const [company, setCompany] = useState(q.get('company') || '')
  const [text, setText] = useState('')
  const params = new URLSearchParams()
  if (kind) params.set('kind', kind)
  const { data, error } = useLoad<any[]>(`problems?${params}`)
  if (!data) return <Loading error={error} />
  const companies = [...new Set(data.map((p) => p.company).filter(Boolean))].sort()
  const rows = data.filter(
    (p) => (!company || p.company === company) && (!text || `${p.title} ${p.summary} ${p.patterns.join(' ')}`.toLowerCase().includes(text.toLowerCase())),
  )
  const title = mode === 'ai' ? 'AI-assisted round: pick a problem' : kind === 'coding' ? 'Classic coding: pick a problem' : kind === 'design' ? 'System design prompts' : 'Problem bank'
  return (
    <div>
      <div className="row">
        <h1 className="grow">{title}</h1>
        <a className="btn" href="#/add-problem">Add a problem</a>
      </div>
      <p className="muted small">
        Titles link to where each question was reported. Summaries, variants and tests are written for Aincrad; nothing is copied from the source. Confidence says how sure the research is that a
        company really asked it.
      </p>
      <div className="row" style={{ marginBottom: 12 }}>
        <select value={kind} onChange={(e) => go(`bank?kind=${e.target.value}${mode ? `&mode=${mode}` : ''}`)} style={{ width: 'auto' }}>
          <option value="">All kinds</option>
          <option value="coding">Coding</option>
          <option value="debug">Debugging</option>
          <option value="design">System design</option>
          <option value="behavioral">Behavioral</option>
        </select>
        <select value={company} onChange={(e) => setCompany(e.target.value)} style={{ width: 'auto' }}>
          <option value="">All companies</option>
          {companies.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input className="grow" placeholder="Search title, pattern" value={text} onChange={(e) => setText(e.target.value)} style={{ width: 'auto' }} />
      </div>
      <div className="tablewrap card">
        <table>
          <thead>
            <tr>
              <th>Problem</th>
              <th>Company</th>
              <th>Round</th>
              <th>Patterns</th>
              <th>Review</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>
                  <a href={`#/problem/${p.id}`}>{p.title}</a>
                  <div className="small muted">{p.difficulty}</div>
                </td>
                <td>{p.company}</td>
                <td className="small">{p.round}</td>
                <td>{p.patterns.slice(0, 3).map((x: string) => <span key={x} className="pill">{x}</span>)}</td>
                <td className="small">{p.due_at ? <span className={Date.parse(p.due_at) < Date.now() ? 'warn' : 'muted'}>{ago(p.due_at)}</span> : <span className="muted">new</span>}</td>
                <td>
                  {mode === 'ai' ? (
                    <a className="btn" href={href('ai', p.id)}>Start</a>
                  ) : (
                    <a className="btn" href={href(modeLinks(p)[0][0], p.id)}>Start</a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function ProblemPage({ id }: { id: string }) {
  const { data: p, error } = useLoad<any>(`problems/${id}`)
  const { data: attempts } = useLoad<any[]>(`attempts?problem=${id}`)
  if (!p) return <Loading error={error} />
  const v = p.data?.variant
  return (
    <div>
      <h1>{p.title}</h1>
      <p>
        {p.company && <span className="pill">{p.company}</span>}
        {p.level && <span className="pill">{p.level}</span>}
        {p.round && <span className="pill">{p.round}</span>}
        {p.difficulty && <span className="pill">{p.difficulty}</span>}
        {p.confidence && conf(p.confidence)}
        {p.patterns.map((x: string) => <span key={x} className="pill">{x}</span>)}
      </p>
      <Section title="Summary">
        <p>{p.summary}</p>
        {v && <p><strong>Aincrad variant:</strong> {v.prompt}</p>}
        {p.data?.prompt && p.kind !== 'behavioral' && <p>{p.data.prompt}</p>}
        <p className="small muted">
          Reported {p.reported || 'date unknown'} · Source: {p.source || 'unknown'}
          {p.url && (
            <>
              {' '}
              · <a href={p.url} target="_blank" rel="noreferrer">original</a>
            </>
          )}
        </p>
      </Section>
      <div className="row" style={{ marginBottom: 14 }}>
        {modeLinks(p).map(([m, label]) => (
          <a key={m} className="btn" href={href(m, p.id)}>{label}</a>
        ))}
      </div>
      <Section title="Attempts">
        {!attempts?.length && <p className="muted small">None yet.</p>}
        {attempts?.map((a) => (
          <p key={a.id} className="small">
            <span className={`pill ${a.result === 'pass' ? 'good' : a.result === 'fail' ? 'bad' : ''}`}>{a.result || 'open'}</span>
            {a.mode} · {ago(a.started_at)} {a.score?.summary && <span className="muted">· {a.score.summary}</span>}
          </p>
        ))}
      </Section>
    </div>
  )
}

const EXAMPLE = `{
  "variant": {
    "kind": "function",
    "fn": "twoSumIndices",
    "params": ["nums: number[]", "target: number"],
    "prompt": "Return the indices of two numbers that add up to target.",
    "examples": [{ "args": [[2, 7, 11], 9], "out": [0, 1] }],
    "hidden": [{ "args": [[3, 3], 6], "out": [0, 1] }, { "args": [[1, 5, 4], 9], "out": [1, 2] }]
  }
}`

export function AddProblem() {
  const [f, setF] = useState<any>({ kind: 'coding', title: '', url: '', company: '', round: '', reported: '', source: '', difficulty: 'medium', confidence: 'medium', summary: '', patterns: '', data: EXAMPLE })
  const [err, setErr] = useState<string | null>(null)
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })
  async function save() {
    try {
      const data = f.data.trim() ? JSON.parse(f.data) : {}
      const p = await post('problems', { ...f, patterns: f.patterns.split(',').map((s: string) => s.trim()).filter(Boolean), data })
      go(`problem/${p.id}`)
    } catch (e: any) {
      setErr(e.message)
    }
  }
  return (
    <div>
      <h1>Add a problem</h1>
      <p className="muted small">
        Store the title and a link, and write your own summary and tests. For coding problems, data.variant follows the same shape as the seed (function or class, examples and hidden cases).
        Design prompts take data.prompt, data.track (backend or frontend), data.curveballs and data.rubric. Behavioral prompts take data.prompt.
      </p>
      <div className="card grid2">
        <label>Kind<select value={f.kind} onChange={set('kind')}><option>coding</option><option>design</option><option>behavioral</option><option>debug</option></select></label>
        <label>Title<input value={f.title} onChange={set('title')} /></label>
        <label>Original URL<input value={f.url} onChange={set('url')} /></label>
        <label>Company<input value={f.company} onChange={set('company')} /></label>
        <label>Round<input value={f.round} onChange={set('round')} /></label>
        <label>Date reported<input value={f.reported} onChange={set('reported')} placeholder="2026-11" /></label>
        <label>Source<input value={f.source} onChange={set('source')} /></label>
        <label>Patterns (comma separated)<input value={f.patterns} onChange={set('patterns')} /></label>
        <label>Difficulty<select value={f.difficulty} onChange={set('difficulty')}><option>easy</option><option>medium</option><option>hard</option></select></label>
        <label>Confidence it was asked<select value={f.confidence} onChange={set('confidence')}><option>high</option><option>medium</option><option>low</option></select></label>
      </div>
      <div className="card">
        <label>Your own summary<textarea value={f.summary} onChange={set('summary')} /></label>
        <label>data (JSON)<textarea className="mono" rows={14} value={f.data} onChange={set('data')} /></label>
        {err && <p className="err">{err}</p>}
        <button className="primary" onClick={save} disabled={!f.title}>Save</button>
      </div>
    </div>
  )
}
