import { Loading, Section, ago, useLoad } from '../ui'
import { Trends } from './settings'

export function History() {
  const { data, error } = useLoad<any[]>('attempts')
  return (
    <div>
      <div className="row">
        <h1 className="grow">History</h1>
        <a className="btn" href="/api/export" download>Export everything (JSON)</a>
      </div>
      <p className="muted small">every table, as JSON</p>
      <Section title="Trends">
        <Trends />
      </Section>
      {!data ? (
        <Loading error={error} />
      ) : (
        <Section title={`Last ${data.length} attempts`}>
          <div className="tablewrap">
            <table>
              <thead>
                <tr><th>When</th><th>Mode</th><th>Problem</th><th>Result</th><th>Summary</th><th></th></tr>
              </thead>
              <tbody>
                {data.map((a) => (
                  <tr key={a.id}>
                    <td className="small">{ago(a.started_at)}</td>
                    <td>{a.mode}</td>
                    <td>{a.problem_id ? <a href={`#/problem/${a.problem_id}`}>{a.title || a.problem_id}</a> : ''}</td>
                    <td><span className={`pill ${a.result === 'pass' ? 'good' : a.result === 'fail' ? 'bad' : ''}`}>{a.result || 'open'}</span></td>
                    <td className="small">{a.score?.summary || ''}</td>
                    <td><a href={`#/log/${a.id}`}>log</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </div>
  )
}
