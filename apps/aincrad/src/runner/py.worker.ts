// Runs candidate Python with Pyodide, entirely in the browser. Loaded once; the page kills it on timeout.
import { judge } from './judge.js'

const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/'
let py: any = null

const toJs = (v: any) => (v && typeof v.toJs === 'function' ? v.toJs({ dict_converter: Object.fromEntries, create_pyproxies: false }) : v)

self.onmessage = async (e: MessageEvent) => {
  const { code, variant } = e.data
  const logs: string[] = []
  try {
    if (!py) {
      const { loadPyodide } = await import(/* @vite-ignore */ `${PYODIDE}pyodide.mjs`)
      py = await loadPyodide({ indexURL: PYODIDE })
    }
    py.setStdout({ batched: (s: string) => logs.push(s) })
    py.setStderr({ batched: (s: string) => logs.push('stderr: ' + s) })
    postMessage({ type: 'started' })
    const ns = py.globals.get('dict')()
    py.runPython(code, { globals: ns })
    const name = variant.kind === 'class' ? variant.className : variant.fn
    const target = ns.get(name)
    if (!target) throw new Error(`Define ${variant.kind === 'class' ? 'class' : 'def'} ${name}`)
    const arg = (a: unknown) => py.toPy(a)
    let impl: any
    if (variant.kind === 'class') {
      impl = function (this: any, ...args: unknown[]) {
        const obj = target(...args.map(arg))
        return new Proxy({}, {
          get: (_t, m) => {
            if (typeof m !== 'string') return undefined
            const fn = obj[m]
            return typeof fn === 'function' ? (...a: unknown[]) => toJs(fn(...a.map(arg))) : undefined
          },
        })
      }
    } else {
      impl = (...args: unknown[]) => toJs(target(...args.map(arg)))
    }
    postMessage({ type: 'result', ...judge(variant, impl), logs })
  } catch (err: any) {
    postMessage({ type: 'error', error: String(err?.message || err), logs })
  }
}
