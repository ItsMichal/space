// Paper transition, the entry the Link imports. It is small on purpose: it decides whether a click gets the effect and loads
// the WebGL engine (./engine.ts, with the page painter in lib/paint) only when one is about to run, or on idle after the page is up.
//
// What runs: the visible part of the current page is captured to a texture and laid on a WebGL sheet over the page; React Router
// renders the destination underneath, shown as soon as it has committed; the sheet crumples in one bouncy drop into a ball while it
// burns away into rising ASCII, and the overlay goes. Plain left clicks on in-app links to another path, and back and forward
// (components/site/CardTransitions.tsx); no hash or same-page links, never the first load, never with reduced motion, never
// before the engine is ready (a click does not wait for it), and any failure falls back to the plain navigation. A navigation while
// one is burning takes over from it.
import { PAPER_TRANSITION } from './config'
import './paper.css'

/** How long a mouse rests on a link before the page is captured for its click, ms. */
const HOVER_MS = 45
/** How long a finger does, in which a scroll shows itself. */
const PRESS_MS = 16

type Engine = typeof import('./engine')
let warmed: Promise<Engine> | null = null
let engine: Engine | null = null

const whenIdle = (fn: () => void, timeout: number) => void ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout }) : setTimeout(fn, Math.min(timeout, 1200)))

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** The transition can run here: on, in a browser with WebGL2, motion allowed. Back and forward ask this (the URL has moved already). */
export function paperReady(): boolean {
  return PAPER_TRANSITION && typeof window !== 'undefined' && !calm() && 'WebGL2RenderingContext' in window
}

/** A click on a link to `to` gets the transition. One already on screen does not stop it: the new one takes over. */
export function paperWants(to: string): boolean {
  if (!paperReady()) return false
  let u: URL
  try {
    u = new URL(to, location.href)
  } catch {
    return false
  }
  return u.origin === location.origin && u.pathname !== location.pathname
}

function warm() {
  if (!warmed) {
    warmed = import('./engine')
    void warmed.then((e) => (engine = e).prewarm()).catch(() => undefined)
  }
  return warmed
}

/** Runs the transition around `go` (the router navigation). Resolves when the live page is back. */
export async function paperNavigate(go: () => Promise<void> | void): Promise<void> {
  let went = false
  const goOnce = () => {
    went = true
    return go()
  }
  try {
    // a click never waits for the engine to load or its shaders to compile: until then it is a plain navigation
    const e = engine
    if (!e?.canRun()) {
      // (loaded but not ready: still compiling, or its context was lost and it is made again)
      if (e) void e.prewarm().catch(() => undefined)
      else void warm().catch(() => (warmed = null))
      return await goOnce()
    }
    await e.runPaper(goOnce)
    // ready for a click on the page now up
    whenIdle(() => void e.prepare().catch(() => undefined), 1500)
  } catch (err) {
    if (process.env.NODE_ENV !== 'production') console.warn('[paper] transition failed, plain navigation', err)
    if (!went) await goOnce()
  }
}

// Fetch the engine once the page is idle, or on the first hover of a link, so the first click does not wait for it.
if (PAPER_TRANSITION && typeof window !== 'undefined') {
  const early = () => {
    if (paperReady()) void warm().catch(() => (warmed = null))
  }
  /** The path a link under this event would crumple the page for. */
  const link = (e: Event) => {
    const a: HTMLAnchorElement | null = (e.target as Element | null)?.closest?.('a[href^="/"]') ?? null
    return a && (!a.target || a.target === '_self') && !a.hasAttribute('download') && paperWants(a.href) ? a : null
  }
  // The page is captured before the click asks for it: once a mouse has rested on a link (its hover look has settled by then), else at
  // the press. A finger that comes down to scroll moves or is cancelled before its turn, and nothing is captured.
  let timer = 0
  const drop = () => clearTimeout(timer)
  const armIn = (a: Element, ms: number) => {
    drop()
    timer = window.setTimeout(() => void warm().then((e) => e.arm(a)).catch(() => undefined), ms)
  }
  const changed = () => {
    drop()
    void warmed?.then((e) => e.stale()).catch(() => undefined)
  }
  let over: Element | null = null
  window.addEventListener(
    'pointerover',
    (e) => {
      const a = link(e)
      if (a === over) return
      over = a
      drop()
      if (!a) return
      early()
      if (e.pointerType === 'mouse') armIn(a, HOVER_MS)
    },
    { passive: true }
  )
  window.addEventListener(
    'pointerdown',
    (e) => {
      const a = link(e)
      if (!a) changed()
      else if (e.button === 0) armIn(a, e.pointerType === 'mouse' ? 0 : PRESS_MS)
    },
    { passive: true }
  )
  window.addEventListener('keydown', (e) => e.key !== 'Enter' && changed(), { passive: true })
  window.addEventListener('focusin', (e) => {
    const a = link(e)
    if (a?.matches(':focus-visible')) armIn(a, HOVER_MS)
  })
  window.addEventListener('pointercancel', drop, { passive: true })
  window.addEventListener('scroll', drop, { passive: true })
  const idle = () => whenIdle(early, 2500)
  if (document.readyState === 'complete') idle()
  else window.addEventListener('load', idle, { once: true })
}
