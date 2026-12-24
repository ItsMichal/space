// How many device pixels a canvas gets. Anything short of the screen's own pixel ratio is stretched by the browser and looks soft, so
// the answer is that ratio, unless the canvas would then hold more pixels than its budget: only then is it drawn smaller.

/** Device pixels per CSS pixel for a canvas of `w` by `h` CSS px that may hold at most `budget` pixels. */
export function crispDpr(w: number, h: number, budget: number, ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1): number {
  const area = Math.max(1, w * h)
  if (area * ratio * ratio <= budget) return ratio
  // a whole fraction of the ratio still maps pixels evenly onto the screen's
  const half = ratio / 2
  if (half >= 1.5 && area * half * half <= budget && budget / area < (0.75 * ratio) ** 2) return half
  return Math.min(ratio, Math.max(Math.min(1, ratio), Math.sqrt(budget / area)))
}
