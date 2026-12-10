// Starts a runner worker per run and kills it when the candidate's code runs too long. Nothing runs on the server.
export type Lang = 'javascript' | 'typescript' | 'python'
export type RunResult = { type: 'result' | 'error' | 'timeout'; error?: string; logs?: string[]; examples?: any[]; hidden?: any[]; passed?: number; total?: number; results?: any[] }

const TIMEOUT_MS = 5000
let pyWorker: Worker | null = null

const make = (lang: Lang) =>
  lang === 'python'
    ? new Worker(new URL('./py.worker.ts', import.meta.url), { type: 'module' })
    : new Worker(new URL('./js.worker.ts', import.meta.url), { type: 'module' })

function run(lang: Lang, msg: unknown, timeoutMs = TIMEOUT_MS): Promise<RunResult> {
  // Python keeps its worker (Pyodide takes seconds to load); JS gets a fresh one per run.
  const w = lang === 'python' ? (pyWorker ??= make('python')) : make(lang)
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const finish = (r: RunResult) => {
      if (timer) clearTimeout(timer)
      w.onmessage = null
      if (lang !== 'python') w.terminate()
      resolve(r)
    }
    w.onmessage = (e) => {
      if (e.data.type === 'started') {
        // The clock starts when the candidate's code starts, not while TypeScript or Pyodide loads.
        timer = setTimeout(() => {
          w.terminate()
          if (lang === 'python') pyWorker = null
          finish({ type: 'timeout', error: `Stopped after ${timeoutMs / 1000}s: infinite loop or too slow.` })
        }, timeoutMs)
        return
      }
      finish(e.data)
    }
    w.onerror = (e) => finish({ type: 'error', error: e.message || 'worker failed to start' })
    w.postMessage(msg)
  })
}

export const runVariant = (lang: Lang, code: string, variant: any) => run(lang, { job: 'variant', language: lang, code, variant })
export const runCodebase = (files: Record<string, string>) => run('javascript', { job: 'modules', files }, 10000)

export function starter(lang: Lang, v: any): string {
  const params = (v.params || []).map((p: string) => p.split(':')[0].trim())
  const doc = (v.params || []).map((p: string) => `${lang === 'python' ? '#' : '//'} ${p}`).join('\n')
  if (v.kind === 'class') {
    const ms = (v.methods || []) as string[]
    if (lang === 'python') return `class ${v.className}:\n${ms.map((m) => `    # ${m}`).join('\n')}\n    def __init__(self):\n        pass\n`
    return `class ${v.className} {\n${ms.map((m) => `  // ${m}`).join('\n')}\n  constructor() {}\n}\n`
  }
  if (lang === 'python') return `${doc}\ndef ${v.fn}(${params.join(', ')}):\n    pass\n`
  if (lang === 'typescript') return `${doc}\nfunction ${v.fn}(${params.map((p: string) => `${p}: any`).join(', ')}): any {\n  \n}\n`
  return `${doc}\nfunction ${v.fn}(${params.join(', ')}) {\n  \n}\n`
}
