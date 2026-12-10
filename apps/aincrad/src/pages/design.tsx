import { useRef, useState } from 'react'
import { post, put, type Msg } from '../api'
import { Chat, GradeView, Loading, ModelPicker, Section, Timer, useAiCall, useDefaultModel, useLoad, useTimer } from '../ui'
import { useAutosave } from './round'

type Box = { id: number; x: number; y: number; label: string }
type Diagram = { boxes: Box[]; edges: [number, number, string][] }

export const diagramText = (d: Diagram) => {
  const name = (id: number) => d.boxes.find((b) => b.id === id)?.label || '?'
  return `Boxes: ${d.boxes.map((b) => b.label).join(', ') || '(none)'}\nArrows: ${d.edges.map(([a, b, l]) => `${name(a)} -> ${name(b)}${l ? ` (${l})` : ''}`).join('; ') || '(none)'}`
}

const BW = 120
const BH = 40

function Canvas({ d, setD }: { d: Diagram; setD: (f: (d: Diagram) => Diagram) => void }) {
  const svg = useRef<SVGSVGElement>(null)
  const [sel, setSel] = useState<number | null>(null)
  const [linking, setLinking] = useState(false)
  const [label, setLabel] = useState('')
  const drag = useRef<{ id: number; dx: number; dy: number } | null>(null)

  const pt = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * 800, y: ((e.clientY - r.top) / r.height) * 420 }
  }
  const add = () => {
    if (!label.trim()) return
    const id = Date.now()
    setD((d) => ({ ...d, boxes: [...d.boxes, { id, x: 40 + ((d.boxes.length * 140) % 640), y: 40 + Math.floor(d.boxes.length / 5) * 90, label: label.trim() }] }))
    setLabel('')
  }
  const down = (e: React.PointerEvent, b: Box) => {
    e.stopPropagation()
    if (linking && sel !== null && sel !== b.id) {
      const l = prompt('Arrow label (optional, e.g. "HTTP", "async")') || ''
      setD((d) => ({ ...d, edges: [...d.edges, [sel, b.id, l]] }))
      setLinking(false)
      setSel(b.id)
      return
    }
    setSel(b.id)
    const p = pt(e)
    drag.current = { id: b.id, dx: p.x - b.x, dy: p.y - b.y }
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    if (!drag.current) return
    const p = pt(e)
    const { id, dx, dy } = drag.current
    setD((d) => ({ ...d, boxes: d.boxes.map((b) => (b.id === id ? { ...b, x: Math.max(0, Math.min(800 - BW, p.x - dx)), y: Math.max(0, Math.min(420 - BH, p.y - dy)) } : b)) }))
  }
  const remove = () => {
    if (sel === null) return
    setD((d) => ({ boxes: d.boxes.filter((b) => b.id !== sel), edges: d.edges.filter(([a, b]) => a !== sel && b !== sel) }))
    setSel(null)
  }
  const center = (id: number) => {
    const b = d.boxes.find((x) => x.id === id)
    return b ? { x: b.x + BW / 2, y: b.y + BH / 2 } : { x: 0, y: 0 }
  }

  return (
    <div>
      <div className="row" style={{ marginBottom: 8 }}>
        <input className="grow" style={{ width: 'auto' }} value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Component name (API, Postgres, Redis, CDN...)" />
        <button onClick={add}>Add box</button>
        <button className={linking ? 'primary' : ''} disabled={sel === null} onClick={() => setLinking(!linking)} title="Select a box, press this, then click the target box">
          {linking ? 'Click target...' : 'Arrow from selected'}
        </button>
        <button className="danger" disabled={sel === null} onClick={remove}>
          Delete
        </button>
      </div>
      <svg ref={svg} className="canvas" viewBox="0 0 800 420" onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerDown={() => setSel(null)}>
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--muted)" />
          </marker>
        </defs>
        {d.edges.map(([a, b, l], i) => {
          const p = center(a)
          const q = center(b)
          // stop the arrow at the target box edge
          const dx = q.x - p.x
          const dy = q.y - p.y
          const t = Math.min(Math.abs(dx) > 0 ? BW / 2 / Math.abs(dx) : 1, Math.abs(dy) > 0 ? BH / 2 / Math.abs(dy) : 1)
          return (
            <g key={i}>
              <line x1={p.x} y1={p.y} x2={q.x - dx * t} y2={q.y - dy * t} markerEnd="url(#arr)" />
              {l && (
                <text x={(p.x + q.x) / 2} y={(p.y + q.y) / 2 - 4} textAnchor="middle" style={{ fontSize: 11, fill: 'var(--muted)' }}>
                  {l}
                </text>
              )}
            </g>
          )
        })}
        {d.boxes.map((b) => (
          <g key={b.id} className={`box ${sel === b.id ? 'sel' : ''}`} onPointerDown={(e) => down(e, b)} style={{ cursor: 'move' }}>
            <rect x={b.x} y={b.y} width={BW} height={BH} rx={6} />
            <text x={b.x + BW / 2} y={b.y + BH / 2 + 4} textAnchor="middle">
              {b.label.slice(0, 16)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

export function Design({ id }: { id: string }) {
  const { data: p, error } = useLoad<any>(`problems/${id}`)
  const [model, setModel] = useDefaultModel()
  const [attempt, setAttempt] = useState<any>(null)
  const [d, setD] = useState<Diagram>({ boxes: [], edges: [] })
  const [notes, setNotes] = useState('')
  const [transcript, setTranscript] = useState<Msg[]>([])
  const grade = useAiCall()
  const left = useTimer(45, !!attempt && !grade.done)
  useAutosave(attempt?.id, { code: JSON.stringify(d), narration: notes, log: transcript })

  if (!p) return <Loading error={error} />
  async function start() {
    setAttempt(await post('attempts', { mode: 'design', problem_id: id, model }))
  }
  async function submit() {
    await put(`attempts/${attempt.id}`, { code: JSON.stringify(d), narration: notes, log: transcript })
    await grade.run({
      mode: 'grade-design',
      attempt_id: attempt.id,
      model,
      messages: [
        {
          role: 'user',
          content: `Final diagram:\n${diagramText(d)}\n\nCandidate notes:\n${notes || '(none)'}\n\nTranscript:\n${transcript.map((m) => `${m.role === 'user' ? 'CANDIDATE' : 'INTERVIEWER'}: ${m.content}`).join('\n\n') || '(no conversation)'}`,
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
      <Section title={`Prompt (${p.data?.track || 'backend'})`}>
        <p>{p.data?.prompt || p.summary}</p>
        <p className="small muted">The interviewer will change the requirements partway through. Drive the conversation: requirements, estimates, design, deep dive, tradeoffs.</p>
      </Section>
      {!attempt ? (
        <button className="primary" onClick={start}>
          Start (45 minutes)
        </button>
      ) : (
        <div className="split">
          <div>
            <Canvas d={d} setD={setD} />
            <Section title="Notes">
              <textarea rows={6} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Requirements, numbers, API, data model, tradeoffs" />
              <button className="primary" onClick={submit} disabled={grade.busy || !!grade.done}>
                Finish and grade
              </button>
            </Section>
          </div>
          <Section title="Interviewer">
            <Chat
              mode="interviewer-design"
              attemptId={attempt.id}
              model={model}
              decorate={(t) => `${t}\n\n<diagram>\n${diagramText(d)}\n</diagram>`}
              onTurn={setTranscript}
              starter="I'm ready. Let me start with clarifying requirements."
            />
          </Section>
        </div>
      )}
      <GradeView {...grade} />
    </div>
  )
}
