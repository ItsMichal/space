import { put } from '../api'
import { useLoad, Loading, Section, ago } from '../ui'

const SCALE = ['unaware', 'heard of it', 'can follow', 'can do with help', 'independent', 'can teach / edge cases']
const PRACTICE: Record<string, string> = {
  dsa: '#/bank?kind=coding',
  'coding-cold': '#/bank?kind=coding',
  'ai-coding': '#/bank?kind=coding&mode=ai',
  comprehension: '#/debug',
  'sd-backend': '#/bank?kind=design',
  'sd-frontend': '#/bank?kind=design',
  behavioral: '#/behavioral',
}

export function Skills() {
  const { data, error, reload } = useLoad<any>('state')
  if (!data) return <Loading error={error} />
  const rate = async (id: string, level: number) => {
    await put(`skills/${id}`, { level })
    reload()
  }
  return (
    <div>
      <h1>Skill map</h1>
      <p className="muted">
        0 {SCALE[0]}, 1 {SCALE[1]}, 2 {SCALE[2]}, 3 {SCALE[3]}, 4 {SCALE[4]}, 5 {SCALE[5]}. Click a dot to set your starting level. After that, a level goes up only after
        2 independent passes (no hints, no tutor help) with at least one cold recall (that problem not touched in the last 3 days). A failed review drops it by one.
      </p>
      {data.skills.map((s: any) => (
        <Section key={s.id} title={s.name} right={<a className="btn" href={PRACTICE[s.id]}>Practice</a>}>
          <p className="small muted">{s.blurb}</p>
          <div className="row">
            <span className="dots">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <i key={n} className={n <= s.level && n > 0 ? 'on' : ''} title={`${n}: ${SCALE[n]}`} onClick={() => rate(s.id, n)} />
              ))}
            </span>
            <strong>{s.level}</strong> <span className="muted small">{SCALE[s.level]}</span>
          </div>
          <p className="small" style={{ marginTop: 6 }}>
            Toward the next level: {s.passes}/2 independent passes, {s.cold_passes}/1 cold. {s.due_at ? `Review ${ago(s.due_at)}.` : 'Not reviewed yet.'}
            {s.self_rated ? ' (starting level self-rated)' : ''}
          </p>
        </Section>
      ))}
    </div>
  )
}
