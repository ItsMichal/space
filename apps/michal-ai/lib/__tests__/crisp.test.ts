import { describe, expect, it } from 'vitest'
import { crispDpr } from '../crisp'

describe('crispDpr', () => {
  it('is the screen ratio while the budget allows it', () => {
    expect(crispDpr(1440, 900, 8e6, 2)).toBe(2)
    expect(crispDpr(390, 844, 5e6, 3)).toBe(3)
    expect(crispDpr(5000, 3000, 8e6, 1)).toBe(1)
  })
  it('stays inside the budget past that, never under one pixel per CSS pixel', () => {
    const d = crispDpr(2560, 1440, 8e6, 2)
    expect(2560 * 1440 * d * d).toBeLessThanOrEqual(8e6 + 1)
    expect(d).toBeGreaterThan(1)
    expect(crispDpr(6000, 4000, 1e6, 2)).toBe(1)
  })
  it('prefers half the ratio, which maps evenly, to a little more that does not', () => {
    expect(crispDpr(1000, 1000, 3e6, 3)).toBe(1.5)
  })
})
