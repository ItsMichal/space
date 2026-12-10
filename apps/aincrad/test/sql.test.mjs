import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { splitSql } from '../worker/sql.js'
import { markerFilter, parseGrade } from '../worker/prompts.js'

test('splitSql keeps semicolons and dashes inside strings', () => {
  const s = splitSql("-- head\nINSERT INTO t VALUES ('a;b -- c', 'it''s');\nSELECT 1; -- tail\n")
  assert.deepEqual(s, ["INSERT INTO t VALUES ('a;b -- c', 'it''s')", 'SELECT 1'])
})

test('seed file splits into one statement per row', () => {
  const sql = readFileSync(new URL('../migrations/0002_seed.sql', import.meta.url), 'utf8')
  const rows = sql.split('\n').filter((l) => l.startsWith('INSERT')).length
  assert.equal(splitSql(sql).length, rows)
})

test('markerFilter hides the planted note even when the marker is split across chunks', () => {
  const f = markerFilter()
  const text = 'here is code\n```js\nx\n```\n<<<PLANTED off by one on line 3'
  let shown = ''
  for (let i = 0; i < text.length; i += 3) shown += f.push(text.slice(i, i + 3))
  const end = f.end()
  shown += end.tail
  assert.equal(shown, 'here is code\n```js\nx\n```\n')
  assert.equal(end.planted, 'off by one on line 3')
})

test('markerFilter passes everything through when there is no marker', () => {
  const f = markerFilter()
  const shown = f.push('a <<') + f.push('< b') + f.end().tail
  assert.equal(shown, 'a <<< b')
  assert.equal(f.end().planted, null)
})

test('parseGrade reads the last json block', () => {
  const g = parseGrade('notes\n```json\n{"result":"pass","scores":{"a":3},"summary":"ok"}\n```')
  assert.equal(g.result, 'pass')
  assert.equal(parseGrade('no block'), null)
})
