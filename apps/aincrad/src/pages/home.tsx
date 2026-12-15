import type { ReactElement } from 'react'
import { useLoad, Loading, ago } from '../ui'
import { href } from './bank'

const W = 26 // castle width in characters

const mirror = (s: string) =>
  [...s]
    .reverse()
    .map((c) => (c === '[' ? ']' : c === ']' ? '[' : c))
    .join('')
const center = (s: string) => ' '.repeat(Math.floor((W - s.length) / 2)) + s
const padTo = (s: string) => s + ' '.repeat(Math.max(0, W - s.length))

/** The tower as text: 10 tiers of 10 floors, narrowest on top. A tier's walls light when reached,
 *  its windows when all ten floors are cleared; each floor is one star on the right, AoC-calendar style. */
function Castle({ floor }: { floor: number }) {
  const lines: ReactElement[] = []
  const top = floor >= 100
  lines.push(<div key="s0"><span className={`spire ${top ? 'on' : 'off'}`}>{center('*')}</span></div>)
  lines.push(<div key="s1"><span className={top ? 'lit' : 'off'}>{center('/\\')}</span></div>)
  lines.push(<div key="s2"><span className={top ? 'lit' : 'off'}>{center('/__\\')}</span></div>)
  for (let k = 9; k >= 0; k--) {
    const w = 6 + 2 * (9 - k)
    const half = '[]:'.repeat(8).slice(0, w / 2)
    const body = half + mirror(half)
    const reached = floor >= k * 10
    const done = floor >= k * 10 + 10
    const pad = ' '.repeat((W - w - 2) / 2)
    const wall = reached ? 'lit' : 'off'
    const parts = body.split(/(\[\])/).filter(Boolean)
    lines.push(
      <div key={k}>
        {pad}
        <span className={wall}>|</span>
        {parts.map((p, i) => (
          <span key={i} className={p === '[]' ? (done ? 'win' : reached ? 'wall' : 'off') : wall}>
            {p}
          </span>
        ))}
        <span className={wall}>|</span>
        {pad}
        <span className={`n ${reached ? 'on' : ''}`}> {String(k * 10 + 10).padStart(3)} </span>
        {Array.from({ length: 10 }, (_, j) => (
          <span key={j} className={`s ${floor > k * 10 + j ? 'on' : ''}`}>*</span>
        ))}
      </div>,
    )
  }
  const rock = ['\\' + ':'.repeat(22) + '/', '\\' + ':'.repeat(16) + '/', '\\' + ':'.repeat(10) + '/', '\\' + '::' + '/']
  const cloud = ['', '~~', '', '      ~~~']
  rock.forEach((r, i) => {
    const line = padTo(center(r))
    lines.push(
      <div key={`r${i}`}>
        <span className="cloud">{cloud[i]}</span>
        <span className="rock">{line.slice(cloud[i].length)}</span>
      </div>,
    )
  })
  return (
    <div className="castle" role="img" aria-label={`Castle, floor ${floor} of 100`}>
      {lines}
    </div>
  )
}

const Stars5 = ({ n }: { n: number }) => (
  <span className="stars5" title={`level ${n}/5`}>
    <b>{'*'.repeat(n)}</b>
    {'*'.repeat(5 - n)}
  </span>
)

export function Home() {
  const { data, error } = useLoad<any>('state')
  if (!data) return <Loading error={error} />
  const { floors, queue, skills, upcoming, pipeline, recent, settings, fix_next } = data
  const gate = floors.gate
  return (
    <div className="grid2">
      <div>
        {!settings.aiConfigured && <p className="warn">ANTHROPIC_API_KEY is not set.</p>}
        <Castle floor={floors.floor} />
        {gate?.needs && !gate.open && (
          <p className="muted small">
            gate {gate.floor}: avg skill {gate.needs} (now {floors.avg})
          </p>
        )}
        {(upcoming.length > 0 || pipeline.length > 0) && (
          <div className="card list">
            <h2>Hunt</h2>
            {upcoming.map((i: any) => (
              <a key={`i${i.id}`} className="item" href={`#/interviews?id=${i.id}`}>
                <span>{i.company} {i.round}</span>
                <span className="meta">{ago(i.at)}</span>
              </a>
            ))}
            {pipeline.map((p: any) => (
              <a key={`p${p.id}`} className="item" href="#/pipeline" title={p.next_action || ''}>
                <span>{p.company} <span className="muted">{p.role}</span></span>
                <span className="meta">{p.stage}</span>
              </a>
            ))}
          </div>
        )}
        {upcoming.length === 0 && pipeline.length === 0 && (
          <p className="muted">
            no leads yet <a href="#/pipeline">[add]</a>
          </p>
        )}
      </div>
      <div>
        <div className="card list">
          <h2>Next</h2>
          {fix_next?.items.map((t: string, i: number) => (
            <a key={`f${i}`} className="item" href={`#/log/${fix_next.attempt_id}`} title="from the AI analysis of your last analyzed round">
              <span>{t}</span>
              <span className="meta">fix</span>
            </a>
          ))}
          {queue.length === 0 && !fix_next && <p className="muted">nothing due <a href="#/bank">[bank]</a></p>}
          {queue.map((q: any) => (
            <a key={q.problem_id} className="item" href={href(q.mode, q.problem_id)} title={q.reason}>
              <span>{q.title}</span>
              <span className="meta">{q.mode}</span>
            </a>
          ))}
        </div>
        <div className="card list">
          <h2>Skills</h2>
          {skills.map((s: any) => (
            <a key={s.id} className="item" href="#/skills" style={{ color: 'var(--text)' }}>
              <span>{s.name}</span>
              <span className="meta skillstars">
                <Stars5 n={s.level} />
              </span>
            </a>
          ))}
        </div>
        {recent.length > 0 && (
          <div className="card list">
            <h2>Recent</h2>
            {recent.map((a: any) => (
              <div key={a.id} className="item" style={{ display: 'flex', gap: '1em' }}>
                <span className={`pill ${a.result === 'pass' ? 'good' : a.result === 'fail' ? 'bad' : ''}`}>{a.result || 'open'}</span>
                <span className="grow">{a.title || a.mode}</span>
                <span className="muted">{ago(a.started_at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
