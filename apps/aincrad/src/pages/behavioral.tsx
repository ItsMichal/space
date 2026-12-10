import { useState } from 'react'
import { del, post, put, type Msg } from '../api'
import { Chat, GradeView, Loading, ModelPicker, Section, useAiCall, useDefaultModel, useLoad } from '../ui'

const storyText = (s: any) => `Title: ${s.title}\nSituation: ${s.situation}\nTask: ${s.task}\nAction: ${s.action}\nResult: ${s.result}`

function StoryForm({ s, onDone }: { s: any; onDone: () => void }) {
  const [f, setF] = useState<any>(s)
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })
  async function save() {
    const body = { title: f.title, situation: f.situation, task: f.task, action: f.action, result: f.result, tags: f.tags }
    if (f.id) await put(`t/stories/${f.id}`, body)
    else await post('t/stories', body)
    onDone()
  }
  return (
    <div className="card">
      <label>Title<input value={f.title || ''} onChange={set('title')} placeholder="Migrated the telemetry pipeline with zero downtime" /></label>
      <label>Situation<textarea value={f.situation || ''} onChange={set('situation')} placeholder="Context, stakes, scale" /></label>
      <label>Task<textarea value={f.task || ''} onChange={set('task')} placeholder="What you owned; what was ambiguous" /></label>
      <label>Action<textarea value={f.action || ''} onChange={set('action')} rows={5} placeholder="What YOU did: decisions, tradeoffs, people you moved" /></label>
      <label>Result<textarea value={f.result || ''} onChange={set('result')} placeholder="Numbers, what changed, what you'd do differently" /></label>
      <label>Tags (conflict, failure, leadership, ambiguity...)<input value={f.tags || ''} onChange={set('tags')} /></label>
      <div className="row">
        <button className="primary" onClick={save} disabled={!f.title}>Save story</button>
        <button onClick={onDone}>Cancel</button>
        {f.id && <button className="danger" onClick={async () => { if (confirm('Delete this story?')) { await del(`t/stories/${f.id}`); onDone() } }}>Delete</button>}
      </div>
    </div>
  )
}

export function Behavioral({ q }: { q: URLSearchParams }) {
  const stories = useLoad<any[]>('t/stories')
  const prompts = useLoad<any[]>('problems?kind=behavioral')
  const [model, setModel] = useDefaultModel()
  const [edit, setEdit] = useState<any>(null)
  const [pid, setPid] = useState(q.get('problem') || '')
  const [sid, setSid] = useState('')
  const [attempt, setAttempt] = useState<any>(null)
  const [transcript, setTranscript] = useState<Msg[]>([])
  const grade = useAiCall()
  if (!stories.data || !prompts.data) return <Loading error={stories.error || prompts.error} />
  const story = stories.data.find((s) => String(s.id) === sid)
  const prompt = prompts.data.find((p) => p.id === pid)

  async function start() {
    setAttempt(await post('attempts', { mode: 'behavioral', problem_id: pid, model }))
  }
  async function submit() {
    await put(`attempts/${attempt.id}`, { log: transcript, narration: story ? storyText(story) : '' })
    const d = await grade.run({
      mode: 'grade-behavioral',
      attempt_id: attempt.id,
      model,
      messages: [
        {
          role: 'user',
          content: `Story:\n${story ? storyText(story) : '(answered live, no prepared story)'}\n\nTranscript:\n${transcript.map((m) => `${m.role === 'user' ? 'CANDIDATE' : 'INTERVIEWER'}: ${m.content}`).join('\n\n')}`,
        },
      ],
    })
    if (d?.grade && story) {
      const sc = d.grade.scores || {}
      const vals = Object.values(sc).map(Number).filter((n) => !isNaN(n))
      await put(`t/stories/${story.id}`, { score: vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : null })
      stories.reload()
    }
  }

  return (
    <div>
      <div className="row">
        <h1 className="grow">Behavioral</h1>
        <ModelPicker value={model} onChange={setModel} />
      </div>
      <p className="muted small">Write STAR stories once, then rehearse them against real prompts. The interviewer digs for senior signal: scope, ambiguity, influence, impact and ownership.</p>
      <div className="grid2">
        <div>
          <Section title="Practice" right={attempt && <span className="pill">in progress</span>}>
            {!attempt ? (
              <>
                <label>
                  Question
                  <select value={pid} onChange={(e) => setPid(e.target.value)}>
                    <option value="">Pick a question</option>
                    {prompts.data.map((p) => (
                      <option key={p.id} value={p.id}>{p.company ? `${p.company}: ` : ''}{p.title}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Story to use
                  <select value={sid} onChange={(e) => setSid(e.target.value)}>
                    <option value="">Answer live (no story)</option>
                    {stories.data.map((s) => (
                      <option key={s.id} value={s.id}>{s.title}</option>
                    ))}
                  </select>
                </label>
                <button className="primary" disabled={!pid} onClick={start}>Start</button>
              </>
            ) : (
              <>
                <p><strong>{prompt?.title}</strong></p>
                <Chat
                  mode="interviewer-behavioral"
                  attemptId={attempt.id}
                  model={model}
                  extra={{ story: story ? storyText(story) : undefined }}
                  onTurn={setTranscript}
                  placeholder="Give your answer, then respond to follow-ups"
                />
                <button className="primary" style={{ marginTop: 8 }} onClick={submit} disabled={!transcript.length || grade.busy || !!grade.done}>
                  Finish and score
                </button>
              </>
            )}
          </Section>
          <GradeView {...grade} />
        </div>
        <Section title={`Story bank (${stories.data.length})`} right={<button onClick={() => setEdit({})}>New story</button>}>
          {edit && <StoryForm s={edit} onDone={() => { setEdit(null); stories.reload() }} />}
          {stories.data.length === 0 && !edit && <p className="muted small">No stories yet. Aim for 6 to 8 that cover conflict, failure, leading without authority, ambiguity and a big technical win.</p>}
          {stories.data.map((s) => (
            <div key={s.id} style={{ borderBottom: '1px solid var(--line)', padding: '8px 0' }}>
              <div className="row">
                <strong className="grow">{s.title}</strong>
                {s.score != null && <span className="pill">score {s.score}/4</span>}
                <button onClick={() => setEdit(s)}>Edit</button>
              </div>
              <div className="small muted">{s.tags}</div>
            </div>
          ))}
        </Section>
      </div>
    </div>
  )
}
