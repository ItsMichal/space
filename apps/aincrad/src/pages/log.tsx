import { useState } from 'react'
import { ktok, money } from '../api'
import { Loading, Section, Text, modelName, useAiCall, useLoad } from '../ui'

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
const clip = (s: string, n = 140) => (s.length > n ? s.slice(0, n) + '...' : s)

/** One line per event: what happened, short. Long bodies (code, prompts, replies) open on click. */
function Row({ e }: { e: any }) {
  let what: React.ReactNode
  let body: string | null = null
  switch (e.type) {
    case 'start':
      what = `${e.mode} round on ${modelName(e.model || '')}${e.language ? `, ${e.language}` : ''}`
      break
    case 'code':
      what = `code saved (${(e.code || '').split('\n').length} lines)`
      body = e.code
      break
    case 'notes':
      what = `notes: ${clip(e.text || '')}`
      body = e.text
      break
    case 'tests':
      what = e.tests?.error ? `tests: error ${clip(String(e.tests.error), 80)}` : `tests: ${e.tests?.passed}/${e.tests?.total} passed${e.tests?.hidden_failed ? `, ${e.tests.hidden_failed} hidden failed` : ''}`
      break
    case 'language':
      what = `switched to ${e.language}`
      break
    case 'model':
      what = `model set to ${modelName(e.model)}`
      break
    case 'hint':
      what = `hint used${e.reason ? ` (${e.reason})` : ''}`
      break
    case 'ai':
      what = (
        <>
          {e.mode} · {ktok((e.input_tokens || 0) + (e.cache_write_tokens || 0) + (e.cache_read_tokens || 0))} in{e.cache_read_tokens ? ` (${ktok(e.cache_read_tokens)} cached)` : ''}, {ktok(e.output_tokens || 0)} out · <span className="star">{money(e.cost || 0)}</span> · {clip(e.prompt || '', 80)}
        </>
      )
      body = `YOU:\n${e.prompt}\n\nAI:\n${e.response}${e.planted ? `\n\n[planted: ${e.planted}]` : ''}`
      break
    case 'ai-skipped':
      what = `skipped ${e.mode} on ${modelName(e.model || '')} (would have been ~${money(e.cost || 0)})`
      break
    case 'finish':
      what = `finished: ${e.result}${e.summary ? `. ${e.summary}` : ''}`
      break
    default:
      what = JSON.stringify(e)
  }
  return (
    <li>
      <span className="t">{mmss(e.t)}</span>
      <span className={`ty ${e.type === 'ai-skipped' ? 'skip' : ''}`}>{e.type}</span>
      {body ? (
        <details>
          <summary>{what}</summary>
          <pre>{body}</pre>
        </details>
      ) : (
        <span>{what}</span>
      )}
    </li>
  )
}

export function AttemptLog({ id }: { id: number }) {
  const [n, setN] = useState(0)
  const { data, error } = useLoad<any>(`attempts/${id}/log`, [n])
  const analysis = useAiCall()
  if (!data) return <Loading error={error} />
  const { attempt: a, problem: p, totals: tot, timeline } = data
  const past = [...timeline].reverse().find((x: any) => x.type === 'ai' && x.mode === 'analyze')
  const shown = analysis.text || (!analysis.busy && past?.response) || ''

  async function analyze() {
    const d = await analysis.run({ mode: 'analyze', attempt_id: id, messages: [] })
    if (d) setN((x) => x + 1)
  }

  return (
    <div>
      <h1>
        Round {id}: {p?.title || a.mode}
      </h1>
      <p className="muted small">
        {a.mode} · {mmss(tot.seconds)} · {a.result || 'open'} · {tot.ai_calls} AI calls ({ktok(tot.input_tokens)} in, {ktok(tot.output_tokens)} out) ·{' '}
        <span className="star">{money(tot.cost)}</span>
        {tot.ai_skipped ? ` · ${tot.ai_skipped} skipped` : ''}
      </p>
      <div className="row">
        <a className="btn" href={`/api/attempts/${id}/log?download`} download>
          Download JSON
        </a>
        <button className="primary" onClick={analyze} disabled={analysis.busy}>
          {analysis.busy ? 'Analyzing...' : past ? 'Analyze again' : 'Analyze'}
        </button>
        <span className="muted small">Haiku 5.5 reads the log; you see the cost before it runs</span>
      </div>
      {analysis.err && <p className="err">{analysis.err}</p>}
      {shown && (
        <Section title="Analysis">
          <Text text={shown} />
        </Section>
      )}
      <Section title={`Timeline (${timeline.length})`}>
        {timeline.length ? (
          <ul className="timeline">
            {timeline.map((e: any, i: number) => (
              <Row key={i} e={e} />
            ))}
          </ul>
        ) : (
          <p className="muted">Nothing recorded yet. Rounds started after this update log every save, test run and AI call.</p>
        )}
      </Section>
    </div>
  )
}
