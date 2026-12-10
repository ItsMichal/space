import { Loading, Section, Text, ago, useLoad } from '../ui'
import { href, modeLinks } from './bank'

const money = (n: number | null) => (n == null ? '' : `$${Math.round(n / 1000)}k`)

export function Companies() {
  const { data, error } = useLoad<any[]>('companies')
  if (!data) return <Loading error={error} />
  return (
    <div>
      <h1>Company prep</h1>
      <div className="grid3">
        {data.map((c) => (
          <a key={c.id} href={`#/company/${c.id}`} className="card" style={{ color: 'var(--text)', textDecoration: 'none' }}>
            <h3>{c.name}</h3>
            <div className="small muted">
              {c.problems} reported questions · {c.top_total ? `top benchmark ${money(c.top_total)}` : 'no comp data'} {c.leads ? `· ${c.leads} lead(s)` : ''}
            </div>
          </a>
        ))}
      </div>
    </div>
  )
}

export function Company({ id }: { id: string }) {
  const { data: c, error } = useLoad<any>(`companies/${id}`)
  if (!c) return <Loading error={error} />
  return (
    <div>
      <div className="row">
        <h1 className="grow">{c.name}</h1>
        {c.careers && <a className="btn" href={c.careers} target="_blank" rel="noreferrer">Careers</a>}
      </div>
      {(c.interviews.length > 0 || c.pipeline.length > 0) && (
        <Section title="Your status">
          {c.pipeline.map((p: any) => (
            <p key={p.id} className="small"><span className="pill">{p.stage}</span> {p.role} · next: {p.next_action} {p.due_date && `by ${p.due_date}`}</p>
          ))}
          {c.interviews.map((i: any) => (
            <p key={i.id} className="small">Interview: {i.round} {i.at} ({ago(i.at)}) <a href={`#/interviews?id=${i.id}`}>cram plan</a></p>
          ))}
          {c.contacts.map((x: any) => (
            <p key={x.id} className="small">Contact: {x.name} ({x.kind}) {x.next_step}</p>
          ))}
        </Section>
      )}
      <Section title="Loop format (from research)">
        {c.loop_md ? <Text text={c.loop_md} /> : <p className="muted">No research notes.</p>}
        <p className="small muted">Sources and dates are in docs/meta-2026.md in the repo. Formats change; confirm with your recruiter.</p>
      </Section>
      <Section title="Drill plan">
        {c.drills.length === 0 && <p className="muted small">None.</p>}
        <ol>
          {c.drills.map((d: any, i: number) => (
            <li key={i} style={{ marginBottom: 6 }}>
              <strong>{d.skill}</strong>: {d.why}{' '}
              {(d.problems || []).map((pid: string) => {
                const p = c.problems.find((x: any) => x.id === pid)
                return p ? <a key={pid} className="pill" href={href(modeLinks(p)[0][0], pid)}>{p.title}</a> : null
              })}
            </li>
          ))}
        </ol>
      </Section>
      <Section title={`Reported questions (${c.problems.length})`}>
        <div className="tablewrap">
          <table>
            <tbody>
              {c.problems.map((p: any) => (
                <tr key={p.id}>
                  <td>
                    <a href={`#/problem/${p.id}`}>{p.title}</a>
                    <div className="small muted">{p.kind} · {p.round} · {p.reported || 'date unknown'} · confidence {p.confidence}</div>
                  </td>
                  <td>
                    {modeLinks(p).slice(0, 2).map(([m, label]) => (
                      <a key={m} className="btn small" style={{ marginRight: 4 }} href={href(m, p.id)}>{label}</a>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section title="Comp benchmarks">
        {c.comp.length === 0 && <p className="muted small">None recorded.</p>}
        {c.comp.map((x: any) => (
          <p key={x.id} className="small"><strong>{x.level}</strong> {money(x.total)} total ({money(x.base)} base) · {x.source} · {x.as_of}</p>
        ))}
      </Section>
    </div>
  )
}
