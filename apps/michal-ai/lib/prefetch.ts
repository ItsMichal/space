// Route prefetching: by the time a link is clicked its page's code, styles and loader data are already in the tab.
//
// React Router's own `prefetch` puts <link rel="prefetch"> in the page, which Safari has never had on by default: on an iPhone it
// did nothing, and every tap waited for the network. This does the same with fetch() and import(), everywhere:
//   - on idle after a page is up: the pages in the nav, then the links on screen (and those that scroll into it), a few at a time;
//   - at once when a link is pointed at, pressed or focused, with the picture its page opens on.
// Loader data is held in memory and handed to React Router's own fetch of the same `.data` URL (`install` wraps window.fetch for
// those URLs only), so a prefetched page starts to render in the same task as the click. No idle prefetching on a metered or very
// slow connection. Private pages (/p/) are never prefetched.
import { matchPath } from 'react-router'

type Route = { id: string; path?: string; index?: boolean; module: string; imports?: string[]; css?: string[] }
type Manifest = { routes: Record<string, Route | undefined> }
type Held = { at: number; body: Promise<Body | null> }
type Body = { buf: ArrayBuffer; headers: [string, string][] }

/** As long as the data's own Cache-Control (public/_headers): max-age plus stale-while-revalidate. It only changes at a deploy. */
const HOLD_MS = 10 * 60_000
/** Pages held at once; the oldest goes first. */
const HOLD_MAX = 40
/** Links fetched ahead at once, and per page visited. */
const AHEAD = 3
const PER_PAGE = 16
const NAV = ['/', '/projects', '/writing', '/about', '/resume']

const held = new Map<string, Held>()
const modules = new Set<string>()

const routes = (): Route[] => Object.values((window as { __reactRouterManifest?: Manifest }).__reactRouterManifest?.routes ?? {}).filter((r) => r !== undefined)

/** The page route a path renders with, or undefined for anything that is not a public page (feeds, files, private pages). */
export function routeFor(pathname: string, all: Route[]): Route | undefined {
  if (pathname.startsWith('/p/')) return undefined
  if (pathname === '/') return all.find((r) => r.index)
  // a static path before one with a parameter, as the router ranks them
  return all
    .filter((r) => r.path && r.path !== '*' && !r.path.includes('.') && matchPath('/' + r.path, pathname))
    .sort((a, b) => Number(a.path!.includes(':')) - Number(b.path!.includes(':')))[0]
}

/** Where React Router fetches a page's loader data. */
export const dataUrl = (pathname: string) => (pathname === '/' ? '/_root.data' : pathname.replace(/\/+$/, '') + '.data')

function holdData(url: string, priority: RequestPriority): Promise<unknown> {
  const h = held.get(url)
  if (h && performance.now() - h.at < HOLD_MS) return h.body
  const body = fetch(url, { priority, credentials: 'same-origin' })
    .then(async (r): Promise<Body | null> => (r.ok ? { buf: await r.arrayBuffer(), headers: [...r.headers] } : null))
    .catch(() => null)
  held.delete(url)
  held.set(url, { at: performance.now(), body })
  if (held.size > HOLD_MAX) held.delete(held.keys().next().value!)
  // a failure is not held: the click asks again itself
  void body.then((b) => b || (held.get(url)?.body === body && held.delete(url)))
  return body
}

function loadCode(route: Route): Promise<unknown> {
  if (modules.has(route.module)) return Promise.resolve()
  modules.add(route.module)
  const forget = () => void modules.delete(route.module)
  // evaluated now, so the click does not compile it; the router's own import() of it then resolves at once
  const code = import(/* @vite-ignore */ route.module).catch(forget)
  const css = (route.css ?? []).filter((href) => !document.querySelector(`link[rel="stylesheet"][href="${href}"]`)).map((href) => fetch(href).then((r) => r.arrayBuffer()).catch(() => undefined))
  return Promise.all([code, ...css])
}

/** Fetches everything the page at `href` needs. Resolves when it is in; never rejects. */
export function prefetch(href: string, priority: RequestPriority = 'high'): Promise<unknown> {
  const u = new URL(href, location.href)
  if (u.origin !== location.origin || u.pathname === location.pathname) return Promise.resolve()
  const route = routeFor(u.pathname, routes())
  return route ? Promise.all([holdData(dataUrl(u.pathname), priority), loadCode(route)]) : Promise.resolve()
}

/** `sizes` of the picture a post opens on (ArticleLayout). It is its card's own, larger: with the card's sources and these sizes the
 * browser picks the very file the page will show. */
export const HERO_SIZES = '(min-width: 1184px) 1120px, calc(100vw - 32px)'
const heroes = new Set<string>()
function hero(a: Element) {
  const source = a.querySelector('picture source') ?? a.closest('.tile, .pv-in, .tl-panel')?.querySelector('picture source')
  const set = source?.getAttribute('srcset')
  if (!source || !set || heroes.has(set)) return
  heroes.add(set)
  const img = new Image()
  img.decoding = 'async'
  img.sizes = HERO_SIZES
  img.srcset = set
}

const anchor = (e: Event) => (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="/"]') ?? null

let installed = false
/** Once, in the browser: hands held data to the router, and prefetches the link under the pointer, the finger or the focus. */
export function install() {
  if (installed || typeof window === 'undefined' || process.env.NODE_ENV === 'development') return
  installed = true
  const real = window.fetch
  window.fetch = (input, init) => {
    if (held.size && (init?.method ?? 'GET') === 'GET' && (typeof input === 'string' || input instanceof URL)) {
      const u = new URL(input, location.href)
      const h = u.origin === location.origin && u.pathname.endsWith('.data') ? held.get(u.pathname) : undefined
      if (h && performance.now() - h.at < HOLD_MS)
        return h.body.then((b) => {
          init?.signal?.throwIfAborted()
          return b ? new Response(b.buf.slice(0), { headers: b.headers }) : real(input, init)
        })
    }
    return real(input, init)
  }
  const now = (e: Event) => {
    const a = anchor(e)
    if (!a) return
    void prefetch(a.href)
    hero(a)
  }
  for (const type of ['pointerover', 'pointerdown', 'focusin']) document.addEventListener(type, now, { passive: true })
}

const whenIdle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 1000))

type Connection = { saveData?: boolean; effectiveType?: string }
const metered = () => {
  const c = (navigator as { connection?: Connection }).connection
  return Boolean(c?.saveData || (c?.effectiveType && /2g/.test(c.effectiveType)))
}

/** Prefetches ahead from the page now up: the nav's pages, then links as they come on screen. Returns a stop. */
export function ahead(): () => void {
  if (process.env.NODE_ENV === 'development' || metered()) return () => {}
  let stopped = false
  let running = 0
  let left = PER_PAGE
  const queue = NAV.slice()
  const pump = () => {
    while (!stopped && running < AHEAD && queue.length) {
      running++
      const href = queue.shift()!
      whenIdle(() => {
        void (stopped ? Promise.resolve() : prefetch(href, 'low')).then(() => {
          running--
          pump()
        })
      })
    }
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        io.unobserve(e.target)
        if (left-- > 0) queue.push((e.target as HTMLAnchorElement).href)
      }
      pump()
    },
    { rootMargin: '200px 0px' }
  )
  const begin = () =>
    whenIdle(() => {
      if (stopped) return
      const seen = new Set<string>()
      for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')) {
        const path = new URL(a.href).pathname
        if (seen.has(path) || path === location.pathname) continue
        seen.add(path)
        io.observe(a)
      }
      pump()
    })
  // not in the way of the page's own loading
  if (document.readyState === 'complete') begin()
  else window.addEventListener('load', begin, { once: true })
  return () => {
    stopped = true
    io.disconnect()
    window.removeEventListener('load', begin)
  }
}
