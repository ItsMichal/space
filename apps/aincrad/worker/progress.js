// @ts-check
// Skill levels, spaced repetition and floors. Pure functions so the rules are unit-tested (test/progress.test.mjs).
//
// Level rules (0 unaware .. 5 can teach):
// - A level goes up only after 2+ independent passes since the last change, at least one of them cold recall.
// - Any failed review drops the level by one and resets the counters.
// - Independent = no hints, no tutor help, no "just tell me". Cold = independent and that problem was not attempted in
//   the previous 3 days.
// Spacing is SM-2 style: a pass multiplies the interval by ease, a fail resets it to 1 day and lowers ease.

export const DAY = 86400000
export const COLD_GAP_DAYS = 3

/** @param {string|null|undefined} iso @param {number} days */
export const addDays = (iso, days) => new Date((iso ? Date.parse(iso) : Date.now()) + days * DAY).toISOString()

/**
 * @param {{ level: number, passes: number, cold_passes: number, interval_days: number, ease: number }} s
 * @param {{ result: 'pass'|'fail'|'partial', independent: boolean, cold: boolean, now: string }} a
 */
export function applySkill(s, a) {
  const next = /** @type {any} */ ({ ...s, last_at: a.now })
  if (a.result === 'fail') {
    next.level = Math.max(0, s.level - 1)
    next.passes = 0
    next.cold_passes = 0
    next.interval_days = 1
    next.ease = Math.max(1.3, s.ease - 0.2)
  } else if (a.result === 'pass') {
    if (a.independent) {
      next.passes = s.passes + 1
      next.cold_passes = s.cold_passes + (a.cold ? 1 : 0)
      if (next.passes >= 2 && next.cold_passes >= 1 && s.level < 5) {
        next.level = s.level + 1
        next.passes = 0
        next.cold_passes = 0
      }
    }
    next.interval_days = Math.min(120, Math.max(1, s.interval_days * s.ease))
    next.ease = Math.min(3, s.ease + (a.independent ? 0.1 : 0))
  } else {
    next.interval_days = Math.max(1, s.interval_days)
  }
  next.due_at = addDays(a.now, next.interval_days)
  return next
}

/**
 * @param {{ interval_days: number, ease: number, reps: number, lapses: number } | null} r
 * @param {{ result: 'pass'|'fail'|'partial', independent: boolean, now: string }} a
 */
export function applySrs(r, a) {
  const cur = r || { interval_days: 0, ease: 2.5, reps: 0, lapses: 0 }
  const next = /** @type {any} */ ({ ...cur, last_result: a.result, last_at: a.now })
  if (a.result === 'fail') {
    next.interval_days = 1
    next.ease = Math.max(1.3, cur.ease - 0.2)
    next.lapses = cur.lapses + 1
    next.reps = 0
  } else if (a.result === 'pass') {
    next.reps = cur.reps + 1
    next.interval_days = next.reps === 1 ? (a.independent ? 3 : 1) : Math.min(180, Math.round(cur.interval_days * cur.ease))
    next.ease = Math.min(3, cur.ease + (a.independent ? 0.1 : -0.05))
  } else {
    next.interval_days = 1
  }
  next.due_at = addDays(a.now, next.interval_days)
  return next
}

/**
 * Floors: each passed graded attempt clears one floor (up to 100). Every 10th floor is a gate: reaching floor g needs an
 * average skill level of at least g / 20 (floor 50 needs 2.5, floor 100 needs 5).
 * @param {number} passes @param {number[]} levels
 */
export function floorsFor(passes, levels) {
  const avg = levels.length ? levels.reduce((a, b) => a + b, 0) / levels.length : 0
  let floor = Math.min(100, passes)
  let gate = null
  for (let g = 10; g <= 100; g += 10) {
    if (floor >= g && avg < g / 20) {
      floor = g - 1
      gate = { floor: g, needs: g / 20, avg }
      break
    }
  }
  if (!gate && floor < 100) {
    const g = Math.ceil((floor + 1) / 10) * 10
    gate = { floor: g, needs: g / 20, avg, open: avg >= g / 20 }
  }
  return { floor, avg: Math.round(avg * 100) / 100, gate }
}

/** Was this attempt cold? Independent, and the same problem was not attempted in the previous COLD_GAP_DAYS days. */
export function isCold(independent, lastAttemptIso, nowIso) {
  if (!independent) return false
  if (!lastAttemptIso) return true
  return Date.parse(nowIso) - Date.parse(lastAttemptIso) >= COLD_GAP_DAYS * DAY
}
