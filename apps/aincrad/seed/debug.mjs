// Code comprehension and debugging challenges (Google-style "read, debug, optimize"; Palantir "re-engineering").
// Each is a small CommonJS codebase that runs in the browser runner: `require('./x')` loads x.js, and tests.js uses the
// globals test(name, fn), eq(actual, expected) and ok(cond, msg). One bug or performance problem is planted; `answer` is
// the key the grader sees (never shown to the candidate before they submit). `fixed` patches prove the key in npm test.

export const debug = [
  {
    id: 'dbg-window-edge',
    title: 'Request throttle lets one extra call through',
    company: 'Google',
    kind: 'bug',
    patterns: ['sliding window', 'boundary conditions'],
    difficulty: 'medium',
    summary: 'A per-client throttle should allow at most N calls in any window. A customer reports bursts of N + 1. Find why, explain it and fix it.',
    files: {
      'clock.js': `// Injectable clock so tests can control time.
let now = 0
module.exports = {
  now: () => now,
  set: (t) => { now = t },
}
`,
      'throttle.js': `const clock = require('./clock')

// Allows at most \`limit\` calls per client in any window of \`windowMs\`.
class Throttle {
  constructor(limit, windowMs) {
    this.limit = limit
    this.windowMs = windowMs
    this.calls = new Map() // client -> timestamps of allowed calls, oldest first
  }

  allow(client) {
    const t = clock.now()
    const log = this.calls.get(client) || []
    // Forget calls that have left the window.
    while (log.length && log[0] < t - this.windowMs) log.shift()
    if (log.length > this.limit) return false
    log.push(t)
    this.calls.set(client, log)
    return true
  }
}

module.exports = { Throttle }
`,
      'tests.js': `const clock = require('./clock')
const { Throttle } = require('./throttle')

test('allows up to the limit', () => {
  clock.set(0)
  const th = new Throttle(2, 1000)
  eq(th.allow('a'), true)
  eq(th.allow('a'), true)
})

test('blocks the call after the limit', () => {
  clock.set(0)
  const th = new Throttle(2, 1000)
  th.allow('a'); th.allow('a')
  eq(th.allow('a'), false)
})

test('a call exactly one window later is allowed', () => {
  clock.set(0)
  const th = new Throttle(1, 1000)
  eq(th.allow('a'), true)
  clock.set(1000)
  eq(th.allow('a'), true)
})

test('clients are independent', () => {
  clock.set(0)
  const th = new Throttle(1, 1000)
  eq(th.allow('a'), true)
  eq(th.allow('b'), true)
})
`,
    },
    answer: {
      file: 'throttle.js',
      explanation: 'Two boundary errors. `log.length > this.limit` lets a call through when the log already holds `limit` calls, so bursts reach limit + 1; it must be `>=`. And a call exactly windowMs old is still kept (`<` instead of `<=`), so the "one window later" call is wrongly counted against the client.',
      fix: 'Evict with `log[0] <= t - this.windowMs` and reject with `log.length >= this.limit`.',
    },
    fixed: [
      ['log[0] < t - this.windowMs', 'log[0] <= t - this.windowMs'],
      ['log.length > this.limit', 'log.length >= this.limit'],
    ],
  },
  {
    id: 'dbg-dedupe-perf',
    title: 'Import job takes minutes on 50k rows',
    company: 'Palantir',
    kind: 'performance',
    patterns: ['complexity', 'hash set'],
    difficulty: 'medium',
    summary: 'A CSV import merges contacts and drops duplicates by email. It is correct but is far too slow on large files. Find the hot spot, explain the complexity and fix it without changing the output.',
    files: {
      'normalize.js': `// Lower-case and trim an email; strip "+tag" from the local part.
function normalizeEmail(raw) {
  const email = String(raw).trim().toLowerCase()
  const at = email.indexOf('@')
  if (at < 0) return email
  const local = email.slice(0, at).split('+')[0]
  return local + email.slice(at)
}

module.exports = { normalizeEmail }
`,
      'merge.js': `const { normalizeEmail } = require('./normalize')

// Keeps the first row for each normalized email, in input order.
function mergeContacts(rows) {
  const out = []
  for (const row of rows) {
    const key = normalizeEmail(row.email)
    const seen = out.some((r) => normalizeEmail(r.email) === key)
    if (!seen) out.push(row)
  }
  return out
}

module.exports = { mergeContacts }
`,
      'tests.js': `const { mergeContacts } = require('./merge')

test('drops duplicates by normalized email, keeps first', () => {
  const rows = [
    { name: 'Ana', email: 'Ana@x.io' },
    { name: 'Ana 2', email: ' ana+work@x.io' },
    { name: 'Bo', email: 'bo@x.io' },
  ]
  eq(mergeContacts(rows).map((r) => r.name), ['Ana', 'Bo'])
})

test('8k rows finish in under 150 ms', () => {
  const rows = []
  for (let i = 0; i < 8000; i++) rows.push({ name: 'n' + i, email: 'user' + (i % 6000) + '@corp.io' })
  const start = Date.now()
  const out = mergeContacts(rows)
  const ms = Date.now() - start
  eq(out.length, 6000)
  ok(ms < 150, 'took ' + ms + ' ms')
})
`,
    },
    answer: {
      file: 'merge.js',
      explanation: '`out.some(...)` rescans every kept row and re-normalizes each email for every input row, so the loop is O(n^2) string work (about 10^9 normalizations for 50k rows).',
      fix: 'Keep a Set of normalized keys: `if (!seen.has(key)) { seen.add(key); out.push(row) }`. O(n) and the same output order.',
    },
    fixed: [
      ['  const out = []\n', '  const out = []\n  const keys = new Set()\n'],
      ['    const seen = out.some((r) => normalizeEmail(r.email) === key)\n    if (!seen) out.push(row)', '    if (!keys.has(key)) { keys.add(key); out.push(row) }'],
    ],
  },
  {
    id: 'dbg-split-cents',
    title: 'Bill split loses or invents cents',
    company: 'Affirm',
    kind: 'bug',
    patterns: ['money', 'floating point', 'rounding'],
    difficulty: 'medium',
    summary: 'A helper splits a total into installments. Finance found plans whose installments do not add up to the total. Find the cause, explain it and fix it.',
    files: {
      'money.js': `// Amounts arrive as decimal dollars from the API, e.g. 100.1
function toCents(dollars) {
  return Math.floor(dollars * 100)
}

function fromCents(cents) {
  return cents / 100
}

module.exports = { toCents, fromCents }
`,
      'plan.js': `const { toCents } = require('./money')

// Split \`total\` dollars into \`n\` installments in cents. Earlier installments absorb the remainder, so they are never
// smaller than later ones, and the parts always add up to the total.
function installments(total, n) {
  const cents = toCents(total)
  const base = Math.floor(cents / n)
  let rest = cents - base * n
  const out = []
  for (let i = 0; i < n; i++) {
    out.push(base + (rest > 0 ? 1 : 0))
    rest--
  }
  return out
}

module.exports = { installments }
`,
      'tests.js': `const { installments } = require('./plan')
const sum = (a) => a.reduce((x, y) => x + y, 0)

test('even split', () => {
  eq(installments(90, 3), [3000, 3000, 3000])
})

test('remainder goes to the first installments', () => {
  eq(installments(100, 3), [3334, 3333, 3333])
})

test('decimal totals keep every cent', () => {
  eq(sum(installments(100.1, 4)), 10010)
  eq(sum(installments(19.99, 2)), 1999)
  eq(sum(installments(0.29, 3)), 29)
})
`,
    },
    answer: {
      file: 'money.js',
      explanation: 'Binary floating point cannot represent most decimal cents: 0.29 * 100 is 28.999999999999996 and 19.99 * 100 is 1998.9999999999998, so Math.floor drops a cent before the split even starts. plan.js is correct.',
      fix: 'Round instead of flooring: `Math.round(dollars * 100)`. Better still, accept integer cents (or a decimal string) at the API boundary.',
    },
    fixed: [['Math.floor(dollars * 100)', 'Math.round(dollars * 100)']],
  },
  {
    id: 'dbg-emitter-skip',
    title: 'Some listeners never fire after a once() handler',
    company: 'Meta',
    kind: 'bug',
    patterns: ['iteration while mutating', 'event systems'],
    difficulty: 'medium',
    summary: 'A tiny event bus supports on, off and once. A handler registered right after a once() handler is sometimes skipped. Find the cause and fix it.',
    files: {
      'bus.js': `class Bus {
  constructor() {
    this.handlers = {}
  }

  on(name, fn) {
    ;(this.handlers[name] ||= []).push(fn)
    return () => this.off(name, fn)
  }

  off(name, fn) {
    const list = this.handlers[name] || []
    const i = list.indexOf(fn)
    if (i >= 0) list.splice(i, 1)
  }

  once(name, fn) {
    const wrap = (...args) => {
      this.off(name, wrap)
      fn(...args)
    }
    return this.on(name, wrap)
  }

  emit(name, ...args) {
    const list = this.handlers[name] || []
    for (let i = 0; i < list.length; i++) list[i](...args)
  }
}

module.exports = { Bus }
`,
      'tests.js': `const { Bus } = require('./bus')

test('on and emit', () => {
  const bus = new Bus()
  const got = []
  bus.on('x', (v) => got.push(v))
  bus.emit('x', 1)
  bus.emit('x', 2)
  eq(got, [1, 2])
})

test('once fires a single time', () => {
  const bus = new Bus()
  let n = 0
  bus.once('x', () => n++)
  bus.emit('x'); bus.emit('x')
  eq(n, 1)
})

test('every handler sees the first emit', () => {
  const bus = new Bus()
  const got = []
  bus.once('x', () => got.push('a'))
  bus.on('x', () => got.push('b'))
  bus.on('x', () => got.push('c'))
  bus.emit('x')
  eq(got, ['a', 'b', 'c'])
})
`,
    },
    answer: {
      file: 'bus.js',
      explanation: 'emit iterates the live array by index. The once wrapper calls off(), which splices itself out of that same array, shifting every later handler one slot left, so the loop index skips the next handler.',
      fix: 'Iterate over a snapshot: `for (const fn of [...list]) fn(...args)` (or `list.slice()`).',
    },
    fixed: [['for (let i = 0; i < list.length; i++) list[i](...args)', 'for (const fn of [...list]) fn(...args)']],
  },
]
