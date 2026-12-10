import { useState } from 'react'
import { post } from '../api'
import { Chat, ModelPicker, useDefaultModel, useLoad, Section } from '../ui'

const TOPICS = ['Sliding window vs two pointers', 'Heaps and top-k', 'Graph BFS/DFS and topological sort', 'Dynamic programming: state design', 'Binary search on the answer', 'Caching and consistency', 'Rate limiting at scale', 'Frontend state and rendering performance', 'Reading an unfamiliar codebase fast']

export function Tutor({ q }: { q: URLSearchParams }) {
  const problemId = q.get('problem') || undefined
  const { data: p } = useLoad<any>(problemId ? `problems/${problemId}` : null)
  const [model, setModel] = useDefaultModel()
  const [topic, setTopic] = useState(q.get('topic') || '')
  const [attempt, setAttempt] = useState<any>(null)
  const [done, setDone] = useState<string | null>(null)

  async function start() {
    setAttempt(await post('attempts', { mode: 'tutor', problem_id: problemId, model }))
  }
  async function finish(result: string) {
    await post(`attempts/${attempt.id}/finish`, { result, summary: `tutor session self-rated ${result}` })
    setDone(result)
  }

  const subject = p?.title || topic
  return (
    <div>
      <div className="row">
        <h1 className="grow">Socratic tutor</h1>
        <ModelPicker value={model} onChange={setModel} />
      </div>
      <p className="muted small">
        One question at a time. A wrong answer gets a narrower question, not the answer. After 2 or 3 misses it explains, then re-tests from another angle. A right answer gets pushback. "Just tell
        me" gives the answer and marks the session as helped. Tutor sessions only schedule reviews; they never raise a level.
      </p>
      {!attempt ? (
        <Section title="What do you want to work on?">
          {p ? (
            <p>
              Problem: <strong>{p.title}</strong> <span className="muted small">{p.summary}</span>
            </p>
          ) : (
            <>
              <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="A topic, a concept, or paste a question" />
              <div style={{ marginTop: 8 }}>
                {TOPICS.map((t) => (
                  <button key={t} className="pill" style={{ minHeight: 0, cursor: 'pointer' }} onClick={() => setTopic(t)}>
                    {t}
                  </button>
                ))}
              </div>
            </>
          )}
          <button className="primary" onClick={start} disabled={!subject} style={{ marginTop: 10 }}>
            Start session
          </button>
        </Section>
      ) : (
        <Section
          title={subject}
          right={
            done ? (
              <span className="pill">{done}</span>
            ) : (
              <span className="row">
                <span className="small muted">End:</span>
                <button onClick={() => finish('pass')}>Got it</button>
                <button onClick={() => finish('partial')}>Shaky</button>
                <button onClick={() => finish('fail')}>Lost</button>
              </span>
            )
          }
        >
          <Chat
            mode="tutor"
            attemptId={attempt.id}
            problemId={problemId}
            model={model}
            extra={{ topic: subject }}
            justTellMe
            starter={`Start. Quiz me on: ${subject}`}
          />
        </Section>
      )}
    </div>
  )
}
