// Shared pieces for timed coding rounds.
import { useEffect, useRef, useState } from 'react'
import { post, put } from '../api'
import { useAiCall, useTimer } from '../ui'
import type { RunResult } from '../runner/run'

export const show = (v: unknown) => JSON.stringify(v)

/** The attempt, timer and grader every timed round shares. The clock stops once the grade is in. */
export function useRound(minutes: number) {
  const [attempt, setAttempt] = useState<any>(null)
  const grade = useAiCall()
  const left = useTimer(minutes, !!attempt && !grade.done)
  const begin = async (body: Record<string, unknown>) => setAttempt(await post('attempts', body))
  return { attempt, begin, grade, left, used: minutes * 60 - left }
}

export function TestResults({ r }: { r: RunResult | null }) {
  if (!r) return null
  if (r.type !== 'result')
    return (
      <div>
        <p className="err">{r.error}</p>
        {r.logs?.length ? <pre>{r.logs.join('\n')}</pre> : null}
      </div>
    )
  return (
    <div>
      <p>
        <strong className={r.passed === r.total ? 'ok' : 'err'}>
          {r.passed}/{r.total} passed
        </strong>{' '}
        <span className="muted small">
          (hidden: {r.hidden?.filter((h) => h.pass).length}/{r.hidden?.length})
        </span>
      </p>
      {r.examples?.map((e, i) => (
        <div key={i} className="small" style={{ marginBottom: 4 }}>
          <span className={e.pass ? 'ok' : 'err'}>{e.pass ? 'pass' : 'fail'}</span> example {i + 1}
          {!e.pass && (
            <span className="muted">
              {' '}
              expected {show(e.want)}, got {e.error ? <span className="err">{e.error}</span> : show(e.got)}
            </span>
          )}
        </div>
      ))}
      {r.hidden?.some((h) => !h.pass && h.error) && <p className="small err">A hidden case threw: {r.hidden.find((h) => h.error)?.error}</p>}
      {r.logs?.length ? <pre>{r.logs.join('\n').slice(0, 4000)}</pre> : null}
    </div>
  )
}

/** Save the work in progress every 15 seconds so a reload does not lose it. */
export function useAutosave(id: number | undefined, body: Record<string, unknown>) {
  const latest = useRef(body)
  latest.current = body
  const [saved, setSaved] = useState<string | null>(null)
  useEffect(() => {
    if (!id) return
    const t = setInterval(() => {
      put(`attempts/${id}`, latest.current).then(() => setSaved(new Date().toLocaleTimeString()), () => {})
    }, 15000)
    return () => clearInterval(t)
  }, [id])
  return saved
}

export const fmtMins = (secs: number) => `${Math.floor(secs / 60)}m ${secs % 60}s`
