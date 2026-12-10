import type { ReactElement } from 'react'
import { useLoad, Loading, Section, ago } from '../ui'
import { href } from './bank'


/** An original floating castle: 100 stacked floors that taper upward, cleared ones lit, gates every 10th. */
function Castle({ floor, gate }: { floor: number; gate: any }) {
  const W = 320
  const H = 460
  const base = 400
  const fh = 3.4
  const rows: ReactElement[] = []
  for (let i = 0; i < 100; i++) {
    const y = base - (i + 1) * fh
    const w = 220 - i * 1.7 + (i % 10 === 9 ? 10 : 0)
    const lit = i < floor
    const isGate = i % 10 === 9
    rows.push(
      <rect
        key={i}
        x={(W - w) / 2}
        y={y}
        width={w}
        height={fh - 0.6}
        rx={1}
        fill={lit ? (isGate ? 'var(--accent2)' : 'var(--accent)') : isGate ? '#33405f' : '#1d2640'}
        opacity={lit ? 0.6 + (i / 100) * 0.4 : 1}
      >
        <title>{`Floor ${i + 1}${isGate ? ' (gate)' : ''}${lit ? ': cleared' : ''}`}</title>
      </rect>,
    )
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 360, display: 'block', margin: '0 auto' }} role="img" aria-label={`Castle, floor ${floor} of 100`}>
      <defs>
        <radialGradient id="glow" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.25" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill="url(#glow)" />
      {/* the rock the castle floats on */}
      <path d={`M${W / 2 - 120} ${base} Q${W / 2} ${base + 70} ${W / 2 + 120} ${base} Z`} fill="#2a2f45" />
      <path d={`M${W / 2 - 60} ${base + 18} L${W / 2} ${base + 62} L${W / 2 + 50} ${base + 20} Z`} fill="#20253a" />
      {rows}
      <path d={`M${W / 2 - 12} ${base - 100 * fh} L${W / 2} ${base - 100 * fh - 24} L${W / 2 + 12} ${base - 100 * fh} Z`} fill={floor >= 100 ? 'var(--accent2)' : '#33405f'} />
      {/* drifting clouds */}
      <ellipse cx="60" cy={base + 40} rx="46" ry="9" fill="#ffffff" opacity="0.06" />
      <ellipse cx="270" cy={base + 22} rx="38" ry="7" fill="#ffffff" opacity="0.06" />
      <text x={W / 2} y={H - 10} textAnchor="middle" fill="var(--muted)" fontSize="13">
        {gate?.needs && !gate.open && gate.floor - 1 === floor ? `Gate ${gate.floor} needs avg level ${gate.needs}` : `Floor ${floor} of 100`}
      </text>
    </svg>
  )
}

export function Home() {
  const { data, error } = useLoad<any>('state')
  if (!data) return <Loading error={error} />
  const { floors, queue, skills, upcoming, pipeline, recent, settings } = data
  return (
    <div>
      {!settings.aiConfigured && (
        <div className="card" style={{ borderColor: 'var(--warn)' }}>
          The AI key is not set. From <code>apps/aincrad</code> run <code>npx wrangler secret put ANTHROPIC_API_KEY</code> (paste the key only into that prompt).
        </div>
      )}
      <div className="grid2">
        <div className="card">
          <Castle floor={floors.floor} gate={floors.gate} />
          <p className="small muted" style={{ textAlign: 'center' }}>
            One floor per passed graded round. Every 10th floor is a gate: floor g needs an average skill level of g/20 (now {floors.avg}).
          </p>
        </div>
        <div>
          <Section title="Next up" right={<a href="#/skills">Skill map</a>}>
            {queue.length === 0 && <p className="muted">Nothing due. Pick anything from the bank.</p>}
            {queue.map((q: any) => (
              <div key={q.problem_id} className="row" style={{ borderBottom: '1px solid var(--line)', padding: '6px 0' }}>
                <div className="grow">
                  <a href={href(q.mode, q.problem_id)}>{q.title}</a>
                  <div className="small muted">
                    {q.company ? `${q.company} · ` : ''}
                    {q.mode} · {q.reason}
                  </div>
                </div>
                <a className="btn" href={href(q.mode, q.problem_id)}>Start</a>
              </div>
            ))}
          </Section>
          <Section title="Upcoming interviews" right={<a href="#/interviews">All</a>}>
            {upcoming.length === 0 && <p className="muted small">None scheduled.</p>}
            {upcoming.map((i: any) => (
              <p key={i.id}>
                <a href={`#/interviews?id=${i.id}`}>{i.company}</a> {i.round} <span className="muted small">{i.at} ({ago(i.at)})</span>
              </p>
            ))}
          </Section>
          <Section title="Pipeline" right={<a href="#/pipeline">All</a>}>
            {pipeline.length === 0 && <p className="muted small">No active leads. Add one in Pipeline.</p>}
            {pipeline.map((p: any) => (
              <p key={p.id} className="small">
                <strong>{p.company}</strong> {p.role} <span className="pill">{p.stage}</span> {p.next_action} {p.due_date && <span className="muted">by {p.due_date}</span>}
              </p>
            ))}
          </Section>
        </div>
      </div>
      <div className="grid2">
        <Section title="Skills">
          {skills.map((s: any) => (
            <div key={s.id} style={{ marginBottom: 8 }}>
              <div className="row small">
                <span className="grow">{s.name}</span>
                <span className="muted">level {s.level}/5</span>
              </div>
              <div className="bar">
                <div style={{ width: `${(s.level / 5) * 100}%` }} />
              </div>
            </div>
          ))}
        </Section>
        <Section title="Recent" right={<a href="#/history">History</a>}>
          {recent.length === 0 && <p className="muted small">No attempts yet.</p>}
          {recent.map((a: any) => (
            <p key={a.id} className="small">
              <span className={`pill ${a.result === 'pass' ? 'good' : a.result === 'fail' ? 'bad' : ''}`}>{a.result || 'open'}</span>
              {a.mode} {a.title || ''} <span className="muted">{ago(a.started_at)}</span>
            </p>
          ))}
        </Section>
      </div>
    </div>
  )
}
