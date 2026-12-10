// Runs candidate JavaScript or TypeScript off the main thread. The page kills this worker on timeout.
import { judge, runModules } from './judge.js'

const TS_URL = 'https://cdn.jsdelivr.net/npm/typescript@5.9.3/lib/typescript.js'
let ts: any = null

async function transpile(code: string) {
  if (!ts) {
    const src = await (await fetch(TS_URL)).text()
    const module: any = { exports: {} }
    new Function('module', 'exports', src)(module, module.exports)
    ts = module.exports
  }
  return ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText as string
}

self.onmessage = async (e: MessageEvent) => {
  const { job, language, code, variant, files } = e.data
  const logs: string[] = []
  const fmt = (a: unknown[]) => a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')
  ;(self as any).console = { ...console, log: (...a: unknown[]) => logs.push(fmt(a)), error: (...a: unknown[]) => logs.push('error: ' + fmt(a)), warn: (...a: unknown[]) => logs.push('warn: ' + fmt(a)) }
  try {
    if (job === 'modules') {
      const js: Record<string, string> = {}
      for (const [p, src] of Object.entries(files as Record<string, string>)) js[p] = p.endsWith('.ts') ? await transpile(src) : src
      postMessage({ type: 'started' })
      const results = runModules(js, 'tests.js', () => performance.now())
      postMessage({ type: 'result', results, logs })
      return
    }
    const js = language === 'typescript' ? await transpile(code) : code
    const name = variant.kind === 'class' ? variant.className : variant.fn
    postMessage({ type: 'started' })
    const impl = new Function(`${js}\n;return typeof ${name} !== 'undefined' ? ${name} : undefined`)()
    if (typeof impl !== 'function') throw new Error(`Define ${variant.kind === 'class' ? 'class' : 'function'} ${name}`)
    postMessage({ type: 'result', ...judge(variant, impl), logs })
  } catch (err: any) {
    postMessage({ type: 'error', error: String(err?.message || err), logs })
  }
}
