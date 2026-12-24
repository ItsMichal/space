'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { SegmentedControl } from './SegmentedControl'
import { PROJECT_FILTERS } from './segments'
import './segmented.css'
import './filter.css'

type Filter = (typeof PROJECT_FILTERS)[number]['value']

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const SETTLE = 'cubic-bezier(0.22, 1, 0.36, 1)'

/** What an element looks like right now, mid-animation included (computed style reflects running animations). */
function visual(el: HTMLElement) {
  const cs = getComputedStyle(el)
  const t = cs.translate
  const y = !t || t === 'none' ? 0 : parseFloat(t.split(' ')[1] ?? '0') || 0
  return { o: parseFloat(cs.opacity) || 0, y, top: el.getBoundingClientRect().top }
}

/**
 * Wraps the (server-rendered) project list with a filter. Every project stays in the HTML. With JS the segmented control
 * sets `data-filter`, and the list rearranges at once: what leaves is gone, what stays glides up into the gap
 * (FLIP, so each row travels from where it was) while newcomers rise in. Interrupting RETARGETS: every
 * animation is replaced by one that starts from the opacity and offset the element has at that instant (a single "from"
 * keyframe, so the end is the element's own resting value), never from the beginning. Without JS the options are plain
 * anchors and `:target` does the filtering.
 */
export function FilteredWork({ options, children }: { options: readonly Filter[]; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const [value, setValue] = useState<Filter>('all')

  const items = () => Array.from(root.current?.querySelectorAll<HTMLElement>('[data-buckets]') ?? [])
  const shows = (el: HTMLElement, f: string) => f === 'all' || (el.dataset.buckets ?? '').split(' ').includes(f)

  const apply = useCallback((next: Filter) => {
    const host = root.current
    if (!host) return
    const els = items()
    const prev = host.dataset.filter ?? 'all'
    if (reduced()) {
      els.forEach((el) => el.getAnimations().forEach((a) => a.cancel()))
      host.dataset.filter = next
      return
    }
    // Read where everything is right now (it may be mid-glide), swap the list in the same task as the press, then glide each one
    // that stays from where it was and fade in the ones that arrive. Nothing is waited for, so the press shows on the next frame.
    const from = new Map(els.filter((el) => shows(el, prev)).map((el) => [el, visual(el)]))
    els.forEach((el) => el.getAnimations().forEach((a) => a.cancel()))
    host.dataset.filter = next
    const now = els.filter((el) => shows(el, next)).map((el) => ({ el, top: el.getBoundingClientRect().top }))
    let k = 0
    for (const { el, top } of now) {
      const v = from.get(el)
      if (v) {
        const dy = v.top - top
        if (Math.abs(dy) > 1 || v.o < 0.99) el.animate([{ opacity: v.o, translate: `0 ${dy}px` }], { duration: 220, easing: SETTLE })
      } else {
        el.animate([{ opacity: 0, translate: '0 14px' }], { duration: 200, delay: Math.min(k++, 5) * 12, easing: SETTLE, fill: 'backwards' })
      }
    }
  }, [])

  const change = (v: string) => {
    setValue(v as Filter)
    apply(v as Filter)
  }

  // A shared link like /projects#f-web lands filtered.
  useEffect(() => {
    const m = location.hash.match(/^#f-(\w+)/)
    const f = m && options.find((o) => o === m[1])
    if (f && f !== 'all') {
      setValue(f)
      if (root.current) root.current.dataset.filter = f
    }
  }, [options])

  return (
    <div ref={root} className="fw" data-filter="all">
      {options.map((o) => (
        <span key={o} id={`f-${o}`} className="fw-mark" aria-hidden />
      ))}
      <div className="fw-bar">
        <SegmentedControl
          label="Filter projects"
          value={value}
          onChange={change}
          options={PROJECT_FILTERS.filter((f) => options.includes(f.value)).map((f) => ({ value: f.value, label: f.label, href: `#f-${f.value}` }))}
        />
      </div>
      {children}
    </div>
  )
}
