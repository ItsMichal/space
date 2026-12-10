// @ts-check
// Splits migration files into statements and applies them once. The Worker runs this on its first request, so a deploy
// never needs a separate `wrangler d1 migrations apply` step (and CI never needs the database id).

/**
 * Split SQL text into statements on top-level semicolons. Understands single-quoted strings ('' escapes) and `--` line
 * comments, which is all the migrations use.
 * @param {string} sql
 */
export function splitSql(sql) {
  const out = []
  let cur = ''
  let inStr = false
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i]
    if (inStr) {
      cur += c
      if (c === "'") inStr = false // a doubled '' closes and immediately reopens
      continue
    }
    if (c === '-' && sql[i + 1] === '-') {
      while (i < sql.length && sql[i] !== '\n') i++
      cur += '\n'
      continue
    }
    if (c === "'") inStr = true
    if (c === ';') {
      if (cur.trim()) out.push(cur.trim())
      cur = ''
      continue
    }
    cur += c
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/** Short stable hash so a changed seed file is re-applied. */
export async function digest(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Apply each migration that has not been applied. Files whose name contains "seed" are re-applied when their content
 * changes (they are idempotent upserts), so editing the problem bank and redeploying is enough.
 * @param {D1Database} db
 * @param {{ name: string, sql: string }[]} files
 */
export async function migrate(db, files) {
  await db.prepare('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, hash TEXT NOT NULL, applied_at TEXT NOT NULL)').run()
  const { results } = await db.prepare('SELECT name, hash FROM _migrations').all()
  const done = new Map(results.map((r) => [String(r.name), String(r.hash)]))
  const applied = []
  for (const f of files) {
    const hash = await digest(f.sql)
    const prev = done.get(f.name)
    if (prev && (prev === hash || !f.name.includes('seed'))) continue
    const stmts = splitSql(f.sql).map((s) => db.prepare(s))
    stmts.push(
      db
        .prepare('INSERT INTO _migrations (name, hash, applied_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET hash = excluded.hash, applied_at = excluded.applied_at')
        .bind(f.name, hash, new Date().toISOString()),
    )
    await db.batch(stmts)
    applied.push(f.name)
  }
  return applied
}
