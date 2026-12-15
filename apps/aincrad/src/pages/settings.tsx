import { useEffect, useState } from 'react'
import { money, put } from '../api'
import { Loading, ModelPicker, Section, useLoad } from '../ui'

export function Settings() {
  const { data, error } = useLoad<any>('settings')
  const state = useLoad<any>('state')
  const [model, setModel] = useState('')
  const [over, setOver] = useState('')
  const [saved, setSaved] = useState('')
  useEffect(() => {
    if (!data) return
    setModel(data.model)
    setOver(String(data.ai_confirm_over ?? '0'))
  }, [data])
  if (!data) return <Loading error={error} />

  async function save() {
    await put('settings', { model, ai_confirm_over: over === '' ? '0' : over })
    setSaved('saved')
    setTimeout(() => setSaved(''), 1500)
  }
  return (
    <div>
      <h1>Settings</h1>
      <Section title="AI">
        <label>
          Default model for new rounds
          <div><ModelPicker value={model} onChange={setModel} /></div>
        </label>
        <label>
          Ask before an AI call when its estimate is at least ($; 0 asks every time)
          <div><input type="number" min="0" step="0.001" value={over} onChange={(e) => setOver(e.target.value)} style={{ maxWidth: 160 }} /></div>
        </label>
        <div className="row">
          <button className="primary" onClick={save}>Save</button>
          <span className="muted small">{saved}</span>
        </div>
        <p className="muted small">
          key {data.aiConfigured ? 'set' : 'not set'}
          {state.data ? ` · spent this month ${money(state.data.spent_month)}` : ''} · chat turns reuse a 5-minute prompt cache
        </p>
      </Section>
      <Section title="Data">
        <p className="small">
          <a href="/api/export" download>[Export everything (JSON)]</a> <a href="#/history">[History and trends]</a>
        </p>
      </Section>
    </div>
  )
}

/** Week by week, newest last: one star per round, like a calendar of practice. */
export function Trends() {
  const { data, error } = useLoad<any[]>('trends')
  if (!data) return <Loading error={error} />
  if (!data.length) return <p className="muted small">no rounds in the last 12 weeks</p>
  return (
    <div className="tablewrap">
      <table className="trends">
        <thead>
          <tr><th>Week of</th><th>Rounds</th><th></th><th>pass / partial / fail</th><th>Minutes</th><th>AI</th></tr>
        </thead>
        <tbody>
          {data.map((w) => (
            <tr key={w.week}>
              <td className="small">{w.first || w.week}</td>
              <td>{w.rounds}</td>
              <td className="stars">{'*'.repeat(Math.min(w.rounds, 20))}</td>
              <td className="small">
                <span className="ok">{w.pass || 0}</span> / <span className="warn">{w.partial || 0}</span> / <span className="err">{w.fail || 0}</span>
              </td>
              <td>{w.minutes}</td>
              <td className="small">{money(w.cost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

