// Aincrad Worker: serves the built SPA from ./dist and the /api routes, all behind Cloudflare Access.
// Every request (assets included, run_worker_first) must carry a valid Access JWT for the owner email, or it gets a 403.
import Anthropic from '@anthropic-ai/sdk'
import { tokenFrom, verifyAccessJwt } from './auth.js'
import { applySkill, applySrs, floorsFor, isCold } from './progress.js'
import { effortFor, isGrade, markerFilter, parseGrade, systemFor } from './prompts.js'
import { migrate } from './sql.js'
import { fixNext } from './analysis.js'
import { CACHED_MODES, CACHE_MIN, CACHE_TTL_MS, costOf, roughTokens, typicalOut } from './cost.js'
import schemaSql from '../migrations/0001_schema.sql'
import seedSql from '../migrations/0002_seed.sql'
import eventsSql from '../migrations/0003_events.sql'
import cacheSql from '../migrations/0004_cache_tokens.sql'

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  ANTHROPIC_API_KEY?: string
  OWNER_EMAIL?: string
  ACCESS_TEAM_DOMAIN?: string
  ACCESS_AUD?: string
  DEV_BYPASS_ACCESS?: string
}

const MIGRATIONS = [
  { name: '0001_schema.sql', sql: schemaSql },
  { name: '0002_seed.sql', sql: seedSql },
  { name: '0003_events.sql', sql: eventsSql },
  { name: '0004_cache_tokens.sql', sql: cacheSql },
]

export const MODELS = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5' } as const
const MODEL_IDS = new Set<string>(Object.values(MODELS))
const PLANT_RATE = 0.35
const MAX_PLANTS = 2

const SECURITY_HEADERS: Record<string, string> = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...SECURITY_HEADERS } })
const fail = (status: number, error: string) => json({ error }, status)
const now = () => new Date().toISOString()
const parse = (s: unknown, fallback: any) => {
  try {
    return typeof s === 'string' ? JSON.parse(s) : fallback
  } catch {
    return fallback
  }
}

let migrated: Promise<unknown> | null = null

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    const local = (url.hostname === 'localhost' || url.hostname === '127.0.0.1') && env.DEV_BYPASS_ACCESS === '1'
    if (!local) {
      const result = await verifyAccessJwt(tokenFrom(request), {
        team: env.ACCESS_TEAM_DOMAIN ?? '',
        aud: env.ACCESS_AUD ?? '',
        email: env.OWNER_EMAIL ?? '',
      })
      if (!result.ok) return new Response('Forbidden', { status: 403, headers: { 'Content-Type': 'text/plain', ...SECURITY_HEADERS } })
    }

    if (!url.pathname.startsWith('/api/')) {
      const res = await env.ASSETS.fetch(request)
      const out = new Response(res.body, res)
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (k !== 'Cache-Control') out.headers.set(k, v)
      return out
    }

    try {
      migrated ??= migrate(env.DB, MIGRATIONS).catch((e) => {
        migrated = null
        throw e
      })
      await migrated
      return await route(request, url, env, ctx)
    } catch (e: any) {
      console.error('api error', e?.message)
      return fail(500, e?.message || 'server error')
    }
  },
} satisfies ExportedHandler<Env>

// ---------------------------------------------------------------- routing

async function route(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const m = request.method
  const parts = url.pathname.split('/').filter(Boolean).slice(1) // drop "api"
  const [a, b, c] = parts
  const body = async () => (m === 'GET' || m === 'DELETE' ? {} : ((await request.json().catch(() => ({}))) as any))

  if (a === 'state' && m === 'GET') return json(await state(env))
  if (a === 'settings') {
    if (m === 'GET') return json(await settings(env))
    if (m === 'PUT') return json(await putSettings(env, await body()))
  }
  if (a === 'skills' && b && m === 'PUT') return json(await rateSkill(env, b, await body()))
  if (a === 'problems') {
    if (!b && m === 'GET') return json(await listProblems(env, url.searchParams))
    if (!b && m === 'POST') return json(await saveProblem(env, null, await body()))
    if (b && m === 'GET') return json(await getProblem(env, b))
    if (b && m === 'PUT') return json(await saveProblem(env, b, await body()))
  }
  if (a === 'companies') {
    if (!b) return json(await listCompanies(env))
    return json(await getCompany(env, b))
  }
  if (a === 't' && b && TABLES[b]) {
    if (!c && m === 'GET') return json(await listRows(env, b))
    if (!c && m === 'POST') return json(await saveRow(env, b, null, await body()))
    if (c && m === 'PUT') return json(await saveRow(env, b, c, await body()))
    if (c && m === 'DELETE') return json(await deleteRow(env, b, c))
  }
  if (a === 'attempts') {
    if (!b && m === 'GET') return json(await listAttempts(env, url.searchParams))
    if (!b && m === 'POST') return json(await startAttempt(env, await body()))
    if (b && !c && m === 'GET') return json(await getAttempt(env, Number(b)))
    if (b && !c && m === 'PUT') return json(await updateAttempt(env, Number(b), await body()))
    if (b && c === 'finish' && m === 'POST') return json(await selfFinish(env, Number(b), await body()))
    if (b && c === 'events' && m === 'POST') return json(await clientEvent(env, Number(b), await body()))
    if (b && c === 'log' && m === 'GET') return attemptLogResponse(env, Number(b), url.searchParams.has('download'))
  }
  if (a === 'ai') {
    if (!b && m === 'POST') return ai(env, ctx, await body())
    if (b === 'estimate' && m === 'POST') return estimate(env, await body())
    if (b === 'log' && m === 'GET') return json(await aiLog(env, Number(url.searchParams.get('attempt'))))
  }
  if (a === 'trends' && m === 'GET') return json(await trends(env))
  if (a === 'export' && m === 'GET') return exportAll(env)
  return fail(404, 'not found')
}

// ---------------------------------------------------------------- settings, skills, state

async function settings(env: Env): Promise<{ model: string; models: typeof MODELS; aiConfigured: boolean; [k: string]: unknown }> {
  const { results } = await env.DB.prepare('SELECT key, value FROM settings').all()
  const s: Record<string, string> = { model: MODELS.sonnet }
  for (const r of results) s[String(r.key)] = String(r.value)
  return { ...s, model: s.model, models: MODELS, aiConfigured: Boolean(env.ANTHROPIC_API_KEY) }
}

async function putSettings(env: Env, b: any) {
  const allowed: Record<string, (v: string) => boolean> = {
    model: (v) => MODEL_IDS.has(v),
    name: () => true,
    // Ask before an AI call only when its estimate is at least this many dollars. 0 asks every time.
    ai_confirm_over: (v) => v.trim() !== '' && Number(v) >= 0,
  }
  const stmts = Object.entries(b)
    .filter(([k, v]) => allowed[k]?.(String(v)))
    .map(([k, v]) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, String(v)))
  if (stmts.length) await env.DB.batch(stmts)
  return settings(env)
}

async function rateSkill(env: Env, id: string, b: any) {
  const level = Math.max(0, Math.min(5, Math.round(Number(b.level))))
  if (!Number.isFinite(level)) throw new Error('level must be 0-5')
  // Self-rating sets the starting point; it never counts as a pass.
  await env.DB.prepare('UPDATE skills SET level = ?, self_rated = 1, passes = 0, cold_passes = 0 WHERE id = ?').bind(level, id).run()
  return env.DB.prepare('SELECT * FROM skills WHERE id = ?').bind(id).first()
}

const MODE_FOR_KIND: Record<string, string> = { coding: 'classic', debug: 'debug', design: 'design', behavioral: 'behavioral' }

async function state(env: Env) {
  const t = now()
  const [skills, passes, due, fresh, recent, upcoming, pipeline, analysis] = await Promise.all([
    env.DB.prepare('SELECT * FROM skills ORDER BY sort').all(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM attempts WHERE result = 'pass' AND mode != 'tutor'").first<{ n: number }>(),
    env.DB.prepare(
      'SELECT s.problem_id, s.due_at, s.lapses, p.title, p.kind, p.skill, p.company FROM srs s JOIN problems p ON p.id = s.problem_id WHERE s.due_at <= ? ORDER BY s.due_at LIMIT 20',
    )
      .bind(t)
      .all(),
    env.DB.prepare('SELECT id, title, kind, skill, company, difficulty FROM problems WHERE id NOT IN (SELECT problem_id FROM srs) ORDER BY company, id').all(),
    env.DB.prepare('SELECT a.id, a.mode, a.problem_id, a.result, a.started_at, a.finished_at, p.title FROM attempts a LEFT JOIN problems p ON p.id = a.problem_id ORDER BY a.id DESC LIMIT 8').all(),
    env.DB.prepare('SELECT * FROM interviews WHERE at >= ? ORDER BY at LIMIT 5').bind(t.slice(0, 10)).all(),
    env.DB.prepare("SELECT id, company, role, stage, next_action, due_date FROM pipeline WHERE stage NOT IN ('rejected', 'closed', 'withdrawn') ORDER BY due_date IS NULL, due_date LIMIT 8").all(),
    // The newest AI analysis of a round from the last two weeks; its "Fix next" lines lead the Next list.
    env.DB.prepare("SELECT attempt_id, response, created_at FROM ai_calls WHERE mode = 'analyze' AND attempt_id IS NOT NULL AND created_at >= ? ORDER BY id DESC LIMIT 1")
      .bind(new Date(Date.now() - 14 * 86400_000).toISOString())
      .first<any>(),
  ])
  const sk = skills.results as any[]
  const floors = floorsFor(passes?.n ?? 0, sk.map((s) => Number(s.level)))

  // Queue: overdue reviews first, then a new problem for each of the weakest skills.
  const queue: any[] = due.results.map((r: any) => ({ ...r, mode: MODE_FOR_KIND[r.kind], reason: r.lapses ? 'review (lapsed before)' : 'review due' }))
  const weakest = [...sk].sort((x, y) => x.level - y.level || String(x.due_at ?? '').localeCompare(String(y.due_at ?? '')))
  const used = new Set(queue.map((q) => q.problem_id))
  for (const s of weakest) {
    if (queue.length >= 8) break
    const skillIds = s.id === 'coding-cold' ? ['dsa'] : s.id === 'ai-coding' ? ['dsa'] : [s.id]
    const p: any = fresh.results.find((r: any) => skillIds.includes(r.skill) && !used.has(r.id))
    if (!p) continue
    used.add(p.id)
    const mode = s.id === 'ai-coding' ? 'ai' : MODE_FOR_KIND[p.kind]
    queue.push({ problem_id: p.id, title: p.title, kind: p.kind, company: p.company, mode, reason: `new: ${s.name} is at level ${s.level}` })
  }
  const fix = analysis ? { attempt_id: analysis.attempt_id, at: analysis.created_at, items: fixNext(analysis.response) } : null
  return { skills: sk, floors, queue, fix_next: fix?.items.length ? fix : null, recent: recent.results, upcoming: upcoming.results, pipeline: pipeline.results, settings: await settings(env), spent_month: await spentSince(env, monthStart()) }
}

/** Week by week for the last 12 weeks: rounds, how they went, minutes practiced and AI spend. */
async function trends(env: Env) {
  const since = new Date(Date.now() - 12 * 7 * 86400_000).toISOString()
  const week = "strftime('%Y-%W', {c})"
  const [rounds, spend] = await Promise.all([
    env.DB.prepare(
      `SELECT ${week.replace('{c}', 'started_at')} AS week, MIN(substr(started_at, 1, 10)) AS first, COUNT(*) AS rounds,
        SUM(result = 'pass') AS pass, SUM(result = 'partial') AS partial, SUM(result = 'fail') AS fail,
        SUM(CASE WHEN finished_at IS NOT NULL THEN (julianday(finished_at) - julianday(started_at)) * 1440 ELSE 0 END) AS minutes
       FROM attempts WHERE started_at >= ? AND mode != 'tutor' GROUP BY week ORDER BY week`,
    )
      .bind(since)
      .all(),
    env.DB.prepare(
      `SELECT ${week.replace('{c}', 'created_at')} AS week, ${SUMS} FROM ai_calls WHERE created_at >= ? GROUP BY week, model`,
    )
      .bind(since)
      .all(),
  ])
  const cost: Record<string, number> = {}
  for (const r of spend.results as any[]) cost[r.week] = (cost[r.week] || 0) + costOf(String(r.model), Number(r.i) || 0, Number(r.o) || 0, Number(r.w) || 0, Number(r.r) || 0)
  const weeks = new Map<string, any>()
  for (const r of rounds.results as any[]) weeks.set(r.week, { ...r, minutes: Math.round(Number(r.minutes) || 0) })
  for (const w of Object.keys(cost)) if (!weeks.has(w)) weeks.set(w, { week: w, rounds: 0, pass: 0, partial: 0, fail: 0, minutes: 0 })
  return [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week)).map((w) => ({ ...w, cost: Number((cost[w.week] || 0).toFixed(4)) }))
}

// ---------------------------------------------------------------- problems and companies

const rowProblem = (r: any) => (r ? { ...r, patterns: parse(r.patterns, []), data: parse(r.data, {}) } : null)

async function listProblems(env: Env, q: URLSearchParams) {
  const where: string[] = []
  const args: string[] = []
  for (const k of ['kind', 'company', 'skill']) {
    const v = q.get(k)
    if (v) {
      where.push(`p.${k} = ? COLLATE NOCASE`)
      args.push(v)
    }
  }
  const sql = `SELECT p.id, p.kind, p.skill, p.title, p.url, p.company, p.level, p.round, p.reported, p.source, p.patterns, p.difficulty, p.confidence, p.summary, p.origin,
    s.due_at, s.reps, s.last_result FROM problems p LEFT JOIN srs s ON s.problem_id = p.id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.kind, p.company, p.title`
  const { results } = await env.DB.prepare(sql).bind(...args).all()
  return results.map((r: any) => ({ ...r, patterns: parse(r.patterns, []) }))
}

/** Full problem for the client. The debug answer key stays on the server until the attempt is graded. */
async function getProblem(env: Env, id: string, withKey = false) {
  const p: any = rowProblem(await env.DB.prepare('SELECT * FROM problems WHERE id = ?').bind(id).first())
  if (!p) throw new Error('no such problem')
  if (!withKey && p.data?.answer) delete p.data.answer
  return p
}

async function saveProblem(env: Env, id: string | null, b: any) {
  const kinds = ['coding', 'design', 'behavioral', 'debug']
  if (!kinds.includes(b.kind)) throw new Error(`kind must be one of ${kinds.join(', ')}`)
  if (!b.title) throw new Error('title is required')
  const pid = id || b.id || `custom-${crypto.randomUUID().slice(0, 8)}`
  const skill = b.skill || { coding: 'dsa', design: 'sd-backend', behavioral: 'behavioral', debug: 'comprehension' }[b.kind as string]
  const cols = { id: pid, kind: b.kind, skill, title: b.title, url: b.url ?? null, company: b.company ?? null, level: b.level ?? null, round: b.round ?? null,
    reported: b.reported ?? null, source: b.source ?? null, patterns: JSON.stringify(b.patterns ?? []), difficulty: b.difficulty ?? null,
    confidence: b.confidence ?? 'custom', summary: b.summary ?? '', data: JSON.stringify(b.data ?? {}), origin: 'custom' }
  const keys = Object.keys(cols)
  await env.DB.prepare(
    `INSERT INTO problems (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')}) ON CONFLICT(id) DO UPDATE SET ${keys.filter((k) => k !== 'id').map((k) => `${k} = excluded.${k}`).join(', ')}`,
  )
    .bind(...Object.values(cols))
    .run()
  return getProblem(env, pid)
}

async function listCompanies(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.name, c.careers,
      (SELECT COUNT(*) FROM problems p WHERE p.company = c.name COLLATE NOCASE) AS problems,
      (SELECT MAX(total) FROM comp WHERE comp.company = c.name COLLATE NOCASE) AS top_total,
      (SELECT COUNT(*) FROM pipeline WHERE pipeline.company = c.name COLLATE NOCASE) AS leads
     FROM companies c ORDER BY c.name`,
  ).all()
  return results
}

async function getCompany(env: Env, id: string) {
  const c: any = await env.DB.prepare('SELECT * FROM companies WHERE id = ?').bind(id).first()
  if (!c) throw new Error('no such company')
  const name = c.name
  const [problems, comp, pipeline, interviews, contacts] = await Promise.all([
    listProblems(env, new URLSearchParams({ company: name })),
    env.DB.prepare('SELECT * FROM comp WHERE company = ? COLLATE NOCASE ORDER BY total DESC').bind(name).all(),
    env.DB.prepare('SELECT * FROM pipeline WHERE company = ? COLLATE NOCASE ORDER BY updated_at DESC').bind(name).all(),
    env.DB.prepare('SELECT * FROM interviews WHERE company = ? COLLATE NOCASE ORDER BY at').bind(name).all(),
    env.DB.prepare('SELECT * FROM contacts WHERE company = ? COLLATE NOCASE ORDER BY name').bind(name).all(),
  ])
  return { ...c, drills: parse(c.drills, []), problems, comp: comp.results, pipeline: pipeline.results, interviews: interviews.results, contacts: contacts.results }
}

// ---------------------------------------------------------------- generic tables (job hub, stories)

type TableDef = { cols: string[]; textId?: boolean; stamp?: boolean; order: string }
const TABLES: Record<string, TableDef> = {
  pipeline: { cols: ['company', 'role', 'level', 'location', 'recruiter', 'stage', 'comp_range', 'fit', 'odds_target', 'next_action', 'due_date', 'notes'], stamp: true, order: 'updated_at DESC' },
  contacts: { cols: ['name', 'company', 'role', 'kind', 'channel', 'last_contact', 'next_step', 'notes'], stamp: true, order: 'name' },
  interviews: { cols: ['company', 'pipeline_id', 'round', 'at', 'format', 'notes'], stamp: true, order: 'at' },
  stories: { cols: ['title', 'situation', 'task', 'action', 'result', 'tags', 'score'], stamp: true, order: 'updated_at DESC' },
  comp: { cols: ['company', 'level', 'total', 'base', 'stock', 'bonus', 'source', 'as_of', 'notes'], textId: true, order: 'company, total DESC' },
  companies: { cols: ['name', 'careers', 'notes'], textId: true, order: 'name' },
}

async function listRows(env: Env, table: string) {
  const { results } = await env.DB.prepare(`SELECT * FROM ${table} ORDER BY ${TABLES[table].order}`).all()
  return results
}

async function saveRow(env: Env, table: string, id: string | null, b: any) {
  const def = TABLES[table]
  const vals: Record<string, unknown> = {}
  for (const c of def.cols) if (c in b) vals[c] = b[c] === '' && /^(fit|odds_target|total|base|stock|bonus|pipeline_id)$/.test(c) ? null : b[c]
  if (def.stamp) vals.updated_at = now()
  if (id) {
    const keys = Object.keys(vals)
    if (!keys.length) throw new Error('nothing to update')
    await env.DB.prepare(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(vals), id).run()
    return env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first()
  }
  if (def.textId) vals.id = b.id || crypto.randomUUID()
  const keys = Object.keys(vals)
  const r = await env.DB.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')}) RETURNING *`).bind(...Object.values(vals)).first()
  return r
}

async function deleteRow(env: Env, table: string, id: string) {
  await env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id).run()
  return { ok: true }
}

// ---------------------------------------------------------------- attempts and progression

const MODES = ['tutor', 'classic', 'ai', 'debug', 'design', 'behavioral']
const SKILLS_FOR_MODE = (mode: string, problemSkill: string | null): string[] =>
  ({ classic: ['dsa', 'coding-cold'], ai: ['ai-coding'], debug: ['comprehension'], design: [problemSkill || 'sd-backend'], behavioral: ['behavioral'] })[mode] ?? []

async function listAttempts(env: Env, q: URLSearchParams) {
  const pid = q.get('problem')
  const stmt = pid
    ? env.DB.prepare('SELECT id, mode, problem_id, started_at, finished_at, result, score, model FROM attempts WHERE problem_id = ? ORDER BY id DESC').bind(pid)
    : env.DB.prepare('SELECT a.id, a.mode, a.problem_id, a.started_at, a.finished_at, a.result, a.score, a.model, p.title FROM attempts a LEFT JOIN problems p ON p.id = a.problem_id ORDER BY a.id DESC LIMIT 100')
  const { results } = await stmt.all()
  return results.map((r: any) => ({ ...r, score: parse(r.score, null) }))
}

async function startAttempt(env: Env, b: any) {
  if (!MODES.includes(b.mode)) throw new Error('bad mode')
  let skill: string | null = null
  if (b.problem_id) skill = ((await env.DB.prepare('SELECT skill FROM problems WHERE id = ?').bind(b.problem_id).first()) as any)?.skill ?? null
  const model = MODEL_IDS.has(b.model) ? b.model : (await settings(env)).model
  const r: any = await env.DB.prepare('INSERT INTO attempts (mode, problem_id, skill, started_at, model, language) VALUES (?, ?, ?, ?, ?, ?) RETURNING *')
    .bind(b.mode, b.problem_id ?? null, skill, now(), model, b.language ?? null)
    .first()
  await logEvent(env, r.id, 'start', { mode: r.mode, problem_id: r.problem_id, model: r.model, language: r.language })
  return r
}

async function getAttempt(env: Env, id: number) {
  const r: any = await env.DB.prepare('SELECT * FROM attempts WHERE id = ?').bind(id).first()
  if (!r) throw new Error('no such attempt')
  return { ...r, log: parse(r.log, []), tests: parse(r.tests, null), score: parse(r.score, null) }
}

async function updateAttempt(env: Env, id: number, b: any) {
  const a = await getAttempt(env, id)
  if (a.finished_at) throw new Error('attempt already finished')
  const vals: Record<string, unknown> = {}
  for (const k of ['code', 'narration', 'language']) if (k in b) vals[k] = String(b[k] ?? '')
  for (const k of ['log', 'tests']) if (k in b) vals[k] = JSON.stringify(b[k])
  if ('model' in b && MODEL_IDS.has(b.model)) vals.model = b.model
  // Hints only ever go up from the client side.
  if (Number(b.hints) > a.hints) vals.hints = Number(b.hints)
  const keys = Object.keys(vals)
  if (keys.length) await env.DB.prepare(`UPDATE attempts SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(vals), id).run()
  // Timeline: a snapshot each time the work actually changed (autosave runs every 15 seconds).
  const events: D1PreparedStatement[] = []
  const ev = (type: string, data: unknown) => events.push(eventStmt(env, id, type, data))
  if ('code' in vals && vals.code !== (a.code ?? '')) ev('code', { code: vals.code })
  if ('narration' in vals && vals.narration !== (a.narration ?? '')) ev('notes', { text: vals.narration })
  if ('language' in vals && vals.language !== (a.language ?? '')) ev('language', { language: vals.language })
  if ('tests' in vals && vals.tests !== JSON.stringify(a.tests)) ev('tests', { tests: b.tests })
  if ('model' in vals && vals.model !== a.model) ev('model', { model: vals.model })
  if ('hints' in vals) ev('hint', { hints: vals.hints })
  if (events.length) await env.DB.batch(events)
  return getAttempt(env, id)
}

/** Tutor sessions (and attempts graded without AI) are finished by the candidate. Tutor results only touch spacing. */
async function selfFinish(env: Env, id: number, b: any) {
  const result = ['pass', 'partial', 'fail'].includes(b.result) ? b.result : 'partial'
  const a = await getAttempt(env, id)
  return finishAttempt(env, a, { result, scores: {}, summary: b.summary || 'self-graded', next: '' }, a.mode !== 'tutor')
}

/** Close an attempt and apply progression. A level change needs an AI grade unless `levels` is true. */
async function finishAttempt(env: Env, a: any, g: any, levels = true) {
  if (a.finished_at) return { attempt: await getAttempt(env, a.id), changes: [] }
  const t = now()
  const independent = a.mode !== 'tutor' && Number(a.hints) === 0
  const prev: any = a.problem_id
    ? await env.DB.prepare('SELECT MAX(started_at) AS last FROM attempts WHERE problem_id = ? AND id != ?').bind(a.problem_id, a.id).first()
    : null
  const cold = isCold(independent, prev?.last ?? null, t)
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare('UPDATE attempts SET finished_at = ?, result = ?, score = ?, feedback = ?, cold = ? WHERE id = ?').bind(
      t, g.result, JSON.stringify({ ...g.scores, summary: g.summary, next: g.next }), g.feedback ?? g.summary ?? '', cold ? 1 : 0, a.id),
    eventStmt(env, a.id, 'finish', { result: g.result, scores: g.scores, summary: g.summary, next: g.next, independent, cold }),
  ]
  const changes: any[] = []
  if (a.problem_id) {
    const r: any = await env.DB.prepare('SELECT * FROM srs WHERE problem_id = ?').bind(a.problem_id).first()
    const n = applySrs(r, { result: g.result, independent, now: t })
    stmts.push(
      env.DB.prepare(
        `INSERT INTO srs (problem_id, due_at, interval_days, ease, reps, lapses, last_result, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(problem_id) DO UPDATE SET due_at = excluded.due_at, interval_days = excluded.interval_days, ease = excluded.ease, reps = excluded.reps,
         lapses = excluded.lapses, last_result = excluded.last_result, last_at = excluded.last_at`,
      ).bind(a.problem_id, n.due_at, n.interval_days, n.ease, n.reps, n.lapses, n.last_result, n.last_at),
    )
  }
  if (levels && a.mode !== 'tutor') {
    for (const sid of SKILLS_FOR_MODE(a.mode, a.skill)) {
      const s: any = await env.DB.prepare('SELECT * FROM skills WHERE id = ?').bind(sid).first()
      if (!s) continue
      const n = applySkill(s, { result: g.result, independent, cold, now: t })
      changes.push({ skill: sid, from: s.level, to: n.level, passes: n.passes, cold_passes: n.cold_passes })
      stmts.push(
        env.DB.prepare('UPDATE skills SET level = ?, passes = ?, cold_passes = ?, interval_days = ?, ease = ?, due_at = ?, last_at = ? WHERE id = ?').bind(
          n.level, n.passes, n.cold_passes, n.interval_days, n.ease, n.due_at, n.last_at, sid),
      )
    }
  }
  await env.DB.batch(stmts)
  return { attempt: await getAttempt(env, a.id), changes, independent, cold }
}

// ---------------------------------------------------------------- AI

const AI_MODES = new Set(['tutor', 'interviewer-classic', 'assistant', 'interviewer-design', 'interviewer-behavioral', 'grade-classic', 'grade-ai', 'grade-debug', 'grade-design', 'grade-behavioral', 'cram', 'analyze'])
const MAX_CHARS = 60000

async function aiLog(env: Env, attemptId: number) {
  const a: any = await env.DB.prepare('SELECT finished_at FROM attempts WHERE id = ?').bind(attemptId).first()
  const { results } = await env.DB.prepare('SELECT id, mode, model, prompt, response, planted, stop_reason, input_tokens, output_tokens, cache_write_tokens, cache_read_tokens, created_at FROM ai_calls WHERE attempt_id = ? ORDER BY id').bind(attemptId).all()
  // Planted-bug notes stay hidden until the round is over.
  return results.map((r: any) => ({ ...r, planted: a?.finished_at ? r.planted : r.planted ? 'hidden until graded' : null }))
}

// ---------------------------------------------------------------- interview log (timeline of one attempt)

const eventStmt = (env: Env, attemptId: number, type: string, data: unknown) =>
  env.DB.prepare('INSERT INTO attempt_events (attempt_id, at, type, data) VALUES (?, ?, ?, ?)').bind(attemptId, now(), type, JSON.stringify(data ?? {}))

async function logEvent(env: Env, attemptId: number | null | undefined, type: string, data: unknown = {}) {
  if (attemptId) await eventStmt(env, attemptId, type, data).run()
}

/** Events only the browser knows about. Everything else is logged by the Worker itself. */
const CLIENT_EVENTS = new Set(['ai-skipped'])

async function clientEvent(env: Env, id: number, b: any) {
  if (!CLIENT_EVENTS.has(b.type)) throw new Error('bad event type')
  await getAttempt(env, id)
  await logEvent(env, id, b.type, b.data ?? {})
  return { ok: true }
}

const monthStart = () => now().slice(0, 7) + '-01'

const SUMS = 'model, SUM(input_tokens) AS i, SUM(output_tokens) AS o, SUM(cache_write_tokens) AS w, SUM(cache_read_tokens) AS r'

/** Dollars spent on AI calls, from the token counts the API reported. */
async function spentSince(env: Env, since: string, attemptId?: number) {
  const stmt = attemptId
    ? env.DB.prepare(`SELECT ${SUMS} FROM ai_calls WHERE attempt_id = ? GROUP BY model`).bind(attemptId)
    : env.DB.prepare(`SELECT ${SUMS} FROM ai_calls WHERE created_at >= ? GROUP BY model`).bind(since)
  const { results } = await stmt.all()
  return results.reduce((sum, r: any) => sum + costOf(String(r.model), Number(r.i) || 0, Number(r.o) || 0, Number(r.w) || 0, Number(r.r) || 0), 0)
}

/** One JSON document for an attempt: the attempt, its problem, totals, and a merged timeline of events and AI calls. */
async function attemptLog(env: Env, id: number, opts: { skipModes?: string[] } = {}) {
  const a = await getAttempt(env, id)
  const problem = a.problem_id ? await env.DB.prepare('SELECT id, title, kind, company, difficulty, url FROM problems WHERE id = ?').bind(a.problem_id).first() : null
  const { results: evs } = await env.DB.prepare('SELECT at, type, data FROM attempt_events WHERE attempt_id = ? ORDER BY id').bind(id).all()
  const calls = (await aiLog(env, id)).filter((c: any) => !opts.skipModes?.includes(c.mode))
  const t0 = Date.parse(a.started_at)
  const sec = (at: string) => Math.max(0, Math.round((Date.parse(at) - t0) / 1000))
  const timeline = [
    ...evs.map((e: any) => ({ at: e.at, t: sec(e.at), type: e.type, ...parse(e.data, {}) })),
    ...calls.map((c: any) => ({
      at: c.created_at, t: sec(c.created_at), type: 'ai', call_id: c.id, mode: c.mode, model: c.model, prompt: c.prompt, response: c.response,
      planted: c.planted, stop_reason: c.stop_reason, input_tokens: c.input_tokens, output_tokens: c.output_tokens,
      cache_write_tokens: c.cache_write_tokens, cache_read_tokens: c.cache_read_tokens,
      cost: Number(costOf(c.model, c.input_tokens || 0, c.output_tokens || 0, c.cache_write_tokens || 0, c.cache_read_tokens || 0).toFixed(5)),
    })),
  ].sort((x, y) => x.at.localeCompare(y.at))
  const totals = {
    seconds: sec(a.finished_at || now()),
    ai_calls: calls.length,
    ai_skipped: evs.filter((e: any) => e.type === 'ai-skipped').length,
    input_tokens: calls.reduce((n: number, c: any) => n + (c.input_tokens || 0) + (c.cache_write_tokens || 0) + (c.cache_read_tokens || 0), 0),
    cache_read_tokens: calls.reduce((n: number, c: any) => n + (c.cache_read_tokens || 0), 0),
    output_tokens: calls.reduce((n: number, c: any) => n + (c.output_tokens || 0), 0),
    cost: Number(timeline.reduce((n, x: any) => n + (x.type === 'ai' ? x.cost : 0), 0).toFixed(5)),
  }
  const { log: _transcript, ...attempt } = a
  return { format: 'aincrad-interview-log/1', exported_at: now(), attempt, problem, totals, timeline }
}

async function attemptLogResponse(env: Env, id: number, download: boolean) {
  const body = JSON.stringify(await attemptLog(env, id), null, 2)
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json',
      ...(download ? { 'Content-Disposition': `attachment; filename="aincrad-attempt-${id}.json"` } : {}),
      ...SECURITY_HEADERS,
    },
  })
}

/** The log as the analyze prompt sees it: earlier analyses left out, code snapshots thinned to one every 2 minutes. */
async function logForAnalysis(env: Env, id: number) {
  const doc: any = await attemptLog(env, id, { skipModes: ['analyze'] })
  const codes = doc.timeline.filter((x: any) => x.type === 'code')
  const lastCode = codes[codes.length - 1]
  let keptAt = -Infinity
  doc.timeline = doc.timeline.filter((x: any) => {
    if (x.type !== 'code' || x === lastCode) return true
    if (x.t - keptAt < 120) return false
    keptAt = x.t
    return true
  })
  return JSON.stringify(doc)
}

// ---------------------------------------------------------------- AI

type Turn = { role: 'user' | 'assistant'; content: string }
type SystemBlock = { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }
type BuiltAi = { mode: string; model: string; system: SystemBlock[]; cached: boolean; messages: Turn[]; maxTokens: number; attempt: any; c: any; last: Turn }

/**
 * Everything a call will send, read from D1. Shared by /api/ai and /api/ai/estimate, so the estimate counts the same
 * prompt. It changes nothing; with `forEstimate` the random planted-bug draw is skipped too.
 */
async function buildAi(env: Env, b: any, forEstimate = false): Promise<BuiltAi | Response> {
  if (!env.ANTHROPIC_API_KEY && !forEstimate) return fail(503, 'ANTHROPIC_API_KEY is not set: run `npx wrangler secret put ANTHROPIC_API_KEY` in apps/aincrad')
  const mode = String(b.mode)
  if (!AI_MODES.has(mode)) return fail(400, 'bad mode')

  const attempt: any = b.attempt_id ? await getAttempt(env, Number(b.attempt_id)) : null
  if (attempt?.finished_at && isGrade(mode)) return fail(409, 'attempt already graded')

  let messages: Turn[]
  if (mode === 'analyze') {
    if (!attempt) return fail(400, 'analyze needs an attempt')
    messages = [{ role: 'user', content: await logForAnalysis(env, attempt.id) }]
  } else {
    messages = (Array.isArray(b.messages) ? b.messages : [])
      .filter((x: any) => (x.role === 'user' || x.role === 'assistant') && typeof x.content === 'string' && x.content.trim())
      .map((x: any) => ({ role: x.role as 'user' | 'assistant', content: x.content.slice(0, MAX_CHARS) }))
    while (messages.length && messages[0].role !== 'user') messages.shift()
    if (!messages.length || messages[messages.length - 1].role !== 'user') return fail(400, 'messages must end with a user turn')
  }

  const problemId = attempt?.problem_id || b.problem_id
  const problem = problemId ? await getProblem(env, problemId, true) : null
  const s = await settings(env)
  const fallback = mode === 'analyze' ? MODELS.haiku : MODEL_IDS.has(attempt?.model) ? attempt.model : s.model
  const model = MODEL_IDS.has(b.model) ? b.model : fallback

  const c: any = { problem, topic: b.topic, language: b.language || attempt?.language, story: b.story, question: b.question }
  // A copy, so the grade-ai log appended below never edits the caller's array.
  const last: Turn = { ...messages[messages.length - 1] }
  messages = [...messages.slice(0, -1), last]
  if (mode === 'assistant' && attempt && !forEstimate) {
    const planted: any = await env.DB.prepare('SELECT COUNT(*) AS n FROM ai_calls WHERE attempt_id = ? AND planted IS NOT NULL').bind(attempt.id).first()
    c.plant = (planted?.n ?? 0) < MAX_PLANTS && Math.random() < PLANT_RATE
  }
  if (mode === 'interviewer-design') {
    const turn = messages.filter((x) => x.role === 'user').length
    const balls = problem?.data?.curveballs || []
    const idx = turn === 3 ? 0 : turn === 6 ? 1 : -1
    if (idx >= 0 && balls[idx]) c.curveball = balls[idx]
  }
  if (mode === 'grade-ai' && attempt) {
    // The grader sees the real log from D1 (with the planted notes), not whatever the client says happened.
    const { results } = await env.DB.prepare("SELECT prompt, response, planted FROM ai_calls WHERE attempt_id = ? AND mode = 'assistant' ORDER BY id").bind(attempt.id).all()
    const log = results
      .map((r: any, i) => `--- call ${i + 1}\nCANDIDATE: ${r.prompt}\nASSISTANT: ${r.response}${r.planted ? `\n[PLANTED BUG, hidden from candidate: ${r.planted}]` : ''}`)
      .join('\n')
    last.content += `\n\n<assistant_log source="server">\n${log || '(the candidate never used the assistant)'}\n</assistant_log>`
  }
  if (mode === 'cram') {
    const iv: any = b.interview_id ? await env.DB.prepare('SELECT * FROM interviews WHERE id = ?').bind(b.interview_id).first() : null
    const company: any = iv ? await env.DB.prepare('SELECT * FROM companies WHERE name = ? COLLATE NOCASE').bind(iv.company).first() : null
    const st = await state(env)
    c.interview = iv
    c.company = company ? { ...company, drills: parse(company.drills, []) } : null
    c.skills = st.skills.map((x: any) => ({ id: x.id, name: x.name, level: x.level }))
    c.due = st.queue.map((q: any) => ({ id: q.problem_id, title: q.title, mode: q.mode }))
  }
  const maxTokens = isGrade(mode) || mode === 'cram' ? 16000 : 8000
  // The system prompt is split so the per-turn parts (a planted bug, a design curveball) come after a stable block.
  // Chat modes mark that block for caching and turn on automatic caching for the growing conversation.
  const cached = CACHED_MODES.has(mode)
  const full = systemFor(mode, c)
  const stable = systemFor(mode, { ...c, plant: false, curveball: undefined })
  const extra = full.startsWith(stable) ? full.slice(stable.length) : ''
  const system: SystemBlock[] = [{ type: 'text', text: extra ? stable : full, ...(cached ? { cache_control: { type: 'ephemeral' as const } } : {}) }]
  if (extra) system.push({ type: 'text', text: extra })
  return { mode, model, system, cached, messages, maxTokens, attempt, c, last }
}

/** Tokens and dollars a call would cost, before anything is sent. Token counting is free; nothing is generated. */
async function estimate(env: Env, b: any): Promise<Response> {
  const built = await buildAi(env, b, true)
  if (built instanceof Response) return built
  const { mode, model, system, cached, messages, maxTokens, attempt } = built
  let input: number
  let counted = true
  try {
    if (!env.ANTHROPIC_API_KEY) throw new Error('no key: rough count')
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY })
    input = (await client.messages.countTokens({ model, system, messages })).input_tokens
  } catch (e: any) {
    console.error('count_tokens failed', e?.status, e?.message)
    counted = false
    input = roughTokens(system.map((x) => x.text).join('') + messages.map((m) => m.content).join('\n'))
  }
  const hist: any = await env.DB.prepare(
    'SELECT AVG(output_tokens) AS avg, COUNT(*) AS n FROM (SELECT output_tokens FROM ai_calls WHERE mode = ? AND model = ? AND output_tokens IS NOT NULL ORDER BY id DESC LIMIT 20)',
  )
    .bind(mode, model)
    .first()
  const fromHistory = Number(hist?.n) >= 3
  const output = fromHistory ? Math.round(Number(hist.avg)) : typicalOut(mode)
  // Caching: the previous turn of this chat (if under 5 minutes old) is read back at the cache price, the rest is written.
  let cacheRead = 0
  let cacheWrite = 0
  if (cached && input >= CACHE_MIN) {
    const prev: any = attempt
      ? await env.DB.prepare('SELECT input_tokens, output_tokens, cache_write_tokens, cache_read_tokens, created_at FROM ai_calls WHERE attempt_id = ? AND mode = ? AND model = ? ORDER BY id DESC LIMIT 1')
          .bind(attempt.id, mode, model)
          .first()
      : null
    if (prev && Date.now() - Date.parse(prev.created_at) < CACHE_TTL_MS) {
      const prevPrompt = (prev.input_tokens || 0) + (prev.cache_write_tokens || 0) + (prev.cache_read_tokens || 0)
      cacheRead = Math.min(input, prevPrompt + (prev.output_tokens || 0))
    }
    cacheWrite = input - cacheRead
  }
  const fresh = input - cacheRead - cacheWrite
  const s = await settings(env)
  return json({
    mode, model, input_tokens: input, counted,
    output_tokens: output, output_basis: fromHistory ? `average of your last ${hist.n} ${mode} calls` : 'typical for this mode',
    max_output_tokens: maxTokens,
    cache_read_tokens: cacheRead,
    cost: costOf(model, fresh, output, cacheWrite, cacheRead),
    cost_max: costOf(model, fresh, maxTokens, cacheWrite, cacheRead),
    spent_attempt: attempt ? await spentSince(env, '', attempt.id) : null,
    spent_month: await spentSince(env, monthStart()),
    confirm_over: Number(s.ai_confirm_over ?? 0) || 0,
  })
}

async function ai(env: Env, ctx: ExecutionContext, b: any): Promise<Response> {
  const built = await buildAi(env, b)
  if (built instanceof Response) return built
  const { mode, model, system, cached, messages, maxTokens, attempt, c, last } = built

  if (attempt && (mode === 'tutor' || mode === 'interviewer-classic') && /\[JUST TELL ME\]/.test(last.content)) {
    await env.DB.batch([
      env.DB.prepare('UPDATE attempts SET hints = hints + 1 WHERE id = ?').bind(attempt.id),
      eventStmt(env, attempt.id, 'hint', { reason: 'just tell me' }),
    ])
  }

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY })
  const enc = new TextEncoder()
  const { readable, writable } = new TransformStream()
  const w = writable.getWriter()
  const send = (o: unknown) => w.write(enc.encode(`data: ${JSON.stringify(o)}\n\n`))

  const run = async () => {
    const filter = mode === 'assistant' && c.plant ? markerFilter() : null
    let shown = ''
    try {
      const stream = client.messages.stream({
        model,
        max_tokens: maxTokens,
        system,
        messages,
        output_config: { effort: effortFor(mode) },
        ...(cached ? { cache_control: { type: 'ephemeral' as const } } : {}),
      })
      for await (const ev of stream) {
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
          const out = filter ? filter.push(ev.delta.text) : ev.delta.text
          if (out) {
            shown += out
            await send({ t: out })
          }
        }
      }
      const final = await stream.finalMessage()
      const u = final.usage
      const cw = u.cache_creation_input_tokens ?? 0
      const cr = u.cache_read_input_tokens ?? 0
      let planted: string | null = null
      if (filter) {
        const end = filter.end()
        if (end.tail) {
          shown += end.tail
          await send({ t: end.tail })
        }
        planted = end.planted
      }
      const full = final.content.map((x: any) => (x.type === 'text' ? x.text : '')).join('')
      // The analyze prompt is the whole log, which is already stored; keep a short note instead of a copy.
      const prompt = mode === 'analyze' ? `(interview log, ${last.content.length} characters)` : last.content.slice(0, MAX_CHARS)
      await env.DB.prepare(
        'INSERT INTO ai_calls (attempt_id, mode, model, prompt, response, planted, stop_reason, input_tokens, output_tokens, cache_write_tokens, cache_read_tokens, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
        .bind(attempt?.id ?? null, mode, model, prompt, shown, planted, final.stop_reason, u.input_tokens, u.output_tokens, cw, cr, now())
        .run()
      if (final.stop_reason === 'refusal') await send({ error: 'The model declined to answer this one. Rephrase and try again.' })
      if (/hint used/i.test(shown) && attempt && mode === 'interviewer-classic') {
        await env.DB.batch([
          env.DB.prepare('UPDATE attempts SET hints = hints + 1 WHERE id = ?').bind(attempt.id),
          eventStmt(env, attempt.id, 'hint', { reason: 'interviewer gave a hint' }),
        ])
      }
      let grade: any = null
      let progress: any = null
      if (isGrade(mode) && attempt) {
        grade = parseGrade(full)
        if (grade) {
          const fresh = await getAttempt(env, attempt.id)
          progress = await finishAttempt(env, fresh, { ...grade, feedback: full.replace(/```json[\s\S]*```\s*$/, '').trim() })
        }
      }
      const cost = costOf(model, u.input_tokens, u.output_tokens, cw, cr)
      await send({ done: true, model, stop_reason: final.stop_reason, usage: final.usage, cost, grade, progress })
    } catch (e: any) {
      console.error('ai error', mode, e?.status, e?.message)
      await send({ error: e?.status ? `Anthropic API ${e.status}: ${e?.error?.error?.message || e.message}` : e?.message || 'AI call failed' })
    } finally {
      await w.close()
    }
  }
  ctx.waitUntil(run())
  return new Response(readable, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', ...SECURITY_HEADERS } })
}

// ---------------------------------------------------------------- export

async function exportAll(env: Env) {
  const tables = ['settings', 'skills', 'srs', 'attempts', 'attempt_events', 'ai_calls', 'stories', 'pipeline', 'contacts', 'interviews', 'comp', 'companies', 'problems']
  const out: Record<string, unknown[]> = {}
  for (const t of tables) out[t] = (await env.DB.prepare(`SELECT * FROM ${t}`).all()).results
  const body = JSON.stringify({ exported_at: now(), app: 'aincrad', tables: out }, null, 2)
  return new Response(body, {
    headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="aincrad-${now().slice(0, 10)}.json"`, ...SECURITY_HEADERS },
  })
}
