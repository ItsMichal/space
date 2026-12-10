// Pure judging helpers shared by the browser runner (Web Worker) and the Node tests. No DOM, no Node APIs.

const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)))
const canon = (v) => JSON.stringify(v)

export function same(got, want, mode = 'exact') {
  if (mode === 'float') {
    if (typeof want === 'number') return typeof got === 'number' && Math.abs(got - want) <= 1e-5 * Math.max(1, Math.abs(want))
    if (Array.isArray(want)) return Array.isArray(got) && got.length === want.length && want.every((w, i) => same(got[i], w, 'float'))
    return canon(got) === canon(want)
  }
  if (mode === 'unordered' && Array.isArray(want) && Array.isArray(got)) {
    return canon([...got].map(canon).sort()) === canon([...want].map(canon).sort())
  }
  // undefined and null both mean "no value" for void methods.
  if ((got === undefined || got === null) && want === null) return true
  return canon(normalize(got)) === canon(normalize(want))
}

// Treat object key order as irrelevant.
function normalize(v) {
  if (Array.isArray(v)) return v.map(normalize)
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, normalize(v[k])]))
  return v
}

/** Run one test case. impl is the user's function (kind function) or class (kind class). */
export function runCase(variant, impl, tc) {
  const mode = variant.compare || 'exact'
  try {
    if (variant.kind === 'class') {
      const [[, ...ctorArgs], ...calls] = tc.ops
      const inst = new impl(...clone(ctorArgs))
      const got = [null]
      for (const [method, ...args] of calls) {
        if (typeof inst[method] !== 'function') throw new Error(`missing method ${method}()`)
        const r = inst[method](...clone(args))
        got.push(r === undefined ? null : r)
      }
      const pass = got.length === tc.out.length && tc.out.every((w, i) => same(got[i], w, mode))
      return { pass, got, want: tc.out }
    }
    const got = impl(...clone(tc.args))
    return { pass: same(got, tc.out, mode), got, want: tc.out }
  } catch (e) {
    return { pass: false, error: String(e && e.message ? e.message : e), want: tc.out ?? tc.out }
  }
}

/** Run a whole variant: visible examples are shown in full, hidden ones only as pass or fail. */
export function judge(variant, impl) {
  const examples = variant.examples.map((tc) => runCase(variant, impl, tc))
  const hidden = variant.hidden.map((tc) => {
    const r = runCase(variant, impl, tc)
    return { pass: r.pass, error: r.error }
  })
  return { examples, hidden, passed: [...examples, ...hidden].filter((r) => r.pass).length, total: examples.length + hidden.length }
}

/** Load a tiny CommonJS codebase from a { path: source } map and run tests.js. Returns per-test results. */
export function runModules(files, entry = 'tests.js', now = () => Date.now()) {
  const cache = {}
  const results = []
  const resolve = (from, spec) => {
    let p = spec.replace(/^\.\//, '')
    if (!p.endsWith('.js')) p += '.js'
    if (!(p in files)) throw new Error(`cannot find module '${spec}' from ${from}`)
    return p
  }
  const load = (path) => {
    if (cache[path]) return cache[path].exports
    const module = { exports: {} }
    cache[path] = module
    const fn = new Function('module', 'exports', 'require', 'test', 'eq', 'ok', files[path] + `\n//# sourceURL=${path}`)
    fn(module, module.exports, (spec) => load(resolve(path, spec)), test, eq, ok)
    return module.exports
  }
  function test(name, body) {
    const t0 = now()
    try {
      body()
      results.push({ name, pass: true, ms: now() - t0 })
    } catch (e) {
      results.push({ name, pass: false, ms: now() - t0, error: String(e && e.message ? e.message : e) })
    }
  }
  function eq(got, want) {
    if (!same(got, want)) throw new Error(`expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`)
  }
  function ok(cond, msg) {
    if (!cond) throw new Error(msg || 'assertion failed')
  }
  load(entry)
  return results
}
