import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applySkill, applySrs, floorsFor, isCold, DAY } from '../worker/progress.js'

const base = { level: 2, passes: 0, cold_passes: 0, interval_days: 1, ease: 2.5 }
const now = '2026-12-07T00:00:00.000Z'

test('one pass never raises a level', () => {
  const s = applySkill(base, { result: 'pass', independent: true, cold: true, now })
  assert.equal(s.level, 2)
  assert.equal(s.passes, 1)
})

test('two independent passes with one cold raise the level and reset counters', () => {
  let s = applySkill(base, { result: 'pass', independent: true, cold: false, now })
  s = applySkill(s, { result: 'pass', independent: true, cold: true, now })
  assert.equal(s.level, 3)
  assert.equal(s.passes, 0)
})

test('two warm passes are not enough', () => {
  let s = applySkill(base, { result: 'pass', independent: true, cold: false, now })
  s = applySkill(s, { result: 'pass', independent: true, cold: false, now })
  assert.equal(s.level, 2)
})

test('assisted passes do not count toward a level', () => {
  let s = applySkill(base, { result: 'pass', independent: false, cold: false, now })
  s = applySkill(s, { result: 'pass', independent: false, cold: false, now })
  assert.equal(s.level, 2)
  assert.equal(s.passes, 0)
})

test('a fail drops a level and resets the counters and interval', () => {
  const s = applySkill({ ...base, passes: 1, cold_passes: 1, interval_days: 10 }, { result: 'fail', independent: true, cold: true, now })
  assert.equal(s.level, 1)
  assert.equal(s.passes, 0)
  assert.equal(s.interval_days, 1)
  assert.equal(applySkill({ ...base, level: 0 }, { result: 'fail', independent: true, cold: true, now }).level, 0)
})

test('level caps at 5', () => {
  let s = { ...base, level: 5 }
  s = applySkill(s, { result: 'pass', independent: true, cold: true, now })
  s = applySkill(s, { result: 'pass', independent: true, cold: true, now })
  assert.equal(s.level, 5)
})

test('srs intervals grow on passes and reset on fails', () => {
  let r = applySrs(null, { result: 'pass', independent: true, now })
  assert.equal(r.interval_days, 3)
  r = applySrs(r, { result: 'pass', independent: true, now })
  assert.equal(r.interval_days, 8)
  r = applySrs(r, { result: 'fail', independent: true, now })
  assert.equal(r.interval_days, 1)
  assert.equal(r.lapses, 1)
  assert.equal(Date.parse(r.due_at) - Date.parse(now), DAY)
})

test('floors stop at a gate until the average level is high enough', () => {
  assert.equal(floorsFor(7, [0, 0]).floor, 7)
  assert.equal(floorsFor(15, [0, 0, 0]).floor, 9)
  assert.equal(floorsFor(15, [1, 0]).floor, 15)
  assert.equal(floorsFor(250, [5, 5]).floor, 100)
  assert.equal(floorsFor(250, [3, 3]).floor, 69)
})

test('cold means independent and a 3+ day gap', () => {
  assert.equal(isCold(true, null, now), true)
  assert.equal(isCold(false, null, now), false)
  assert.equal(isCold(true, '2026-12-05T00:00:00.000Z', now), false)
  assert.equal(isCold(true, '2026-12-04T00:00:00.000Z', now), true)
})
