// Reference solutions for every coding variant in seed/coding.mjs. npm test runs them against every visible and hidden
// case, so a wrong expected value in the bank fails CI instead of failing me in practice.

export const solutions = {
  stainBoxArea(grid) {
    let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1
    grid.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch === '#') { r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c) }
    }))
    return r1 < 0 ? 0 : (r1 - r0 + 1) * (c1 - c0 + 1)
  },
  mergeInto(a, m, b, n) {
    let i = m - 1, j = n - 1, k = m + n - 1
    while (j >= 0) a[k--] = i >= 0 && a[i] > b[j] ? a[i--] : b[j--]
    return a
  },
  modPow(base, exp, mod) {
    let result = 1n, b = BigInt(base) % BigInt(mod), e = BigInt(exp)
    const m = BigInt(mod)
    while (e > 0n) { if (e & 1n) result = (result * b) % m; b = (b * b) % m; e >>= 1n }
    return Number(result % m)
  },
  normalizePath(path) {
    const st = []
    for (const part of path.split('/')) {
      if (part === '' || part === '.') continue
      if (part === '..') st.pop()
      else st.push(part)
    }
    return '/' + st.join('/')
  },
  bracketsToAdd(s) {
    let open = 0, add = 0
    for (const ch of s) {
      if (ch === '(') open++
      else if (ch === ')') { if (open) open--; else add++ }
    }
    return open + add
  },
  countRunsWithTotal(nums, k) {
    const seen = new Map([[0, 1]])
    let sum = 0, count = 0
    for (const x of nums) { sum += x; count += seen.get(sum - k) || 0; seen.set(sum, (seen.get(sum) || 0) + 1) }
    return count
  },
  shortestRunAtLeast(nums, k) {
    const pre = [0]
    for (const x of nums) pre.push(pre[pre.length - 1] + x)
    const dq = []
    let best = Infinity
    for (let i = 0; i < pre.length; i++) {
      while (dq.length && pre[i] - pre[dq[0]] >= k) best = Math.min(best, i - dq.shift())
      while (dq.length && pre[dq[dq.length - 1]] >= pre[i]) dq.pop()
      dq.push(i)
    }
    return best === Infinity ? -1 : best
  },
  countIslands(grid) {
    const g = grid.map((r) => [...r])
    let n = 0
    const sink = (r, c) => {
      const st = [[r, c]]
      g[r][c] = '~'
      while (st.length) {
        const [y, x] = st.pop()
        for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ny = y + dy, nx = x + dx
          if (g[ny]?.[nx] === 'L') { g[ny][nx] = '~'; st.push([ny, nx]) }
        }
      }
    }
    g.forEach((row, r) => row.forEach((ch, c) => { if (ch === 'L') { n++; sink(r, c) } }))
    return n
  },
  canSplitEvenly(w) {
    const total = w.reduce((a, b) => a + b, 0)
    if (total % 2) return false
    const half = total / 2
    const dp = new Array(half + 1).fill(false)
    dp[0] = true
    for (const x of w) for (let s = half; s >= x; s--) dp[s] = dp[s] || dp[s - x]
    return dp[half]
  },
  minStartFuel(grid) {
    const R = grid.length, C = grid[0].length
    const need = Array.from({ length: R + 1 }, () => new Array(C + 1).fill(Infinity))
    need[R][C - 1] = need[R - 1][C] = 1
    for (let r = R - 1; r >= 0; r--) for (let c = C - 1; c >= 0; c--) need[r][c] = Math.max(1, Math.min(need[r + 1][c], need[r][c + 1]) - grid[r][c])
    return need[0][0]
  },
  minHeaviestShift(tasks, k) {
    let lo = Math.max(...tasks), hi = tasks.reduce((a, b) => a + b, 0)
    const fits = (cap) => {
      let n = 1, cur = 0
      for (const t of tasks) { if (cur + t > cap) { n++; cur = t } else cur += t }
      return n <= k
    }
    while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (fits(mid)) hi = mid; else lo = mid + 1 }
    return lo
  },
  longestStreak(days) {
    const s = new Set(days)
    let best = 0
    for (const d of s) if (!s.has(d - 1)) { let n = 1; while (s.has(d + n)) n++; best = Math.max(best, n) }
    return best
  },
  RollingMean: class {
    constructor(size) { this.size = size; this.q = []; this.sum = 0 }
    add(v) { this.q.push(v); this.sum += v; if (this.q.length > this.size) this.sum -= this.q.shift(); return this.sum / this.q.length }
  },
  smallerToRight(scores) {
    const sorted = [...new Set(scores)].sort((a, b) => a - b)
    const rank = new Map(sorted.map((v, i) => [v, i + 1]))
    const bit = new Array(sorted.length + 1).fill(0)
    const out = new Array(scores.length)
    for (let i = scores.length - 1; i >= 0; i--) {
      let r = rank.get(scores[i]) - 1, s = 0
      for (; r > 0; r -= r & -r) s += bit[r]
      out[i] = s
      for (let j = rank.get(scores[i]); j < bit.length; j += j & -j) bit[j]++
    }
    return out
  },
  LruCache: class {
    constructor(cap) { this.cap = cap; this.m = new Map() }
    get(k) { if (!this.m.has(k)) return -1; const v = this.m.get(k); this.m.delete(k); this.m.set(k, v); return v }
    put(k, v) { this.m.delete(k); this.m.set(k, v); if (this.m.size > this.cap) this.m.delete(this.m.keys().next().value) }
  },
  minPrintRate(jobs, hours) {
    let lo = 1, hi = Math.max(...jobs)
    const ok = (r) => jobs.reduce((h, p) => h + Math.ceil(p / r), 0) <= hours
    while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (ok(mid)) hi = mid; else lo = mid + 1 }
    return lo
  },
  heldWater(h) {
    let l = 0, r = h.length - 1, lm = 0, rm = 0, w = 0
    while (l < r) {
      if (h[l] < h[r]) { lm = Math.max(lm, h[l]); w += lm - h[l]; l++ } else { rm = Math.max(rm, h[r]); w += rm - h[r]; r-- }
    }
    return w
  },
  bootOrder(n, deps) {
    const indeg = new Array(n).fill(0), adj = Array.from({ length: n }, () => [])
    for (const [a, b] of deps) { adj[b].push(a); indeg[a]++ }
    const ready = []
    for (let i = 0; i < n; i++) if (!indeg[i]) ready.push(i)
    const out = []
    while (ready.length) {
      ready.sort((a, b) => a - b)
      const x = ready.shift()
      out.push(x)
      for (const y of adj[x]) if (--indeg[y] === 0) ready.push(y)
    }
    return out.length === n ? out : []
  },
  shortestFlight(grid) {
    const n = grid.length
    if (grid[0][0] || grid[n - 1][n - 1]) return -1
    const dist = grid.map((r) => r.map(() => 0))
    dist[0][0] = 1
    const q = [[0, 0]]
    for (let i = 0; i < q.length; i++) {
      const [y, x] = q[i]
      if (y === n - 1 && x === n - 1) return dist[y][x]
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const ny = y + dy, nx = x + dx
        if (grid[ny]?.[nx] === 0 && !dist[ny][nx]) { dist[ny][nx] = dist[y][x] + 1; q.push([ny, nx]) }
      }
    }
    return -1
  },
  minutesToAlert(grid) {
    const g = grid.map((r) => [...r])
    let q = [], idle = 0
    g.forEach((row, r) => row.forEach((v, c) => { if (v === 2) q.push([r, c]); if (v === 1) idle++ }))
    let t = 0
    while (q.length && idle) {
      const next = []
      for (const [y, x] of q) for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (g[y + dy]?.[x + dx] === 1) { g[y + dy][x + dx] = 2; idle--; next.push([y + dy, x + dx]) }
      }
      q = next
      t++
    }
    return idle ? -1 : t
  },
  maxInView(targets, fov, [tx, ty]) {
    let same = 0
    const angles = []
    for (const [x, y] of targets) {
      if (x === tx && y === ty) same++
      else angles.push((Math.atan2(y - ty, x - tx) * 180) / Math.PI)
    }
    angles.sort((a, b) => a - b)
    const all = [...angles, ...angles.map((a) => a + 360)]
    let best = 0
    for (let i = 0, j = 0; i < all.length; i++) {
      while (all[i] - all[j] > fov + 1e-9) j++
      best = Math.max(best, i - j + 1)
    }
    return Math.min(best, angles.length) + same
  },
  expandCallsigns(pattern) {
    const groups = []
    for (let i = 0; i < pattern.length; i++) {
      if (pattern[i] === '{') { const j = pattern.indexOf('}', i); groups.push(pattern.slice(i + 1, j).split(',')); i = j } else groups.push([pattern[i]])
    }
    let out = ['']
    for (const g of groups) out = out.flatMap((p) => g.map((ch) => p + ch))
    return out.sort()
  },
  longestRelayLoop(next) {
    const seenAt = new Array(next.length).fill(0)
    let clock = 1, best = -1
    for (let s = 0; s < next.length; s++) {
      if (seenAt[s]) continue
      const start = clock
      let x = s
      while (x !== -1 && !seenAt[x]) { seenAt[x] = clock++; x = next[x] }
      if (x !== -1 && seenAt[x] >= start) best = Math.max(best, clock - seenAt[x])
    }
    return best
  },
  mergeBusy(blocks) {
    const out = []
    for (const [s, e] of [...blocks].sort((a, b) => a[0] - b[0])) {
      const last = out[out.length - 1]
      if (last && s <= last[1]) last[1] = Math.max(last[1], e)
      else out.push([s, e])
    }
    return out
  },
  invertedDepthSum(nested) {
    const items = []
    const walk = (list, d) => list.forEach((x) => (Array.isArray(x) ? walk(x, d + 1) : items.push([x, d])))
    walk(nested, 1)
    const max = Math.max(0, ...items.map(([, d]) => d))
    return items.reduce((s, [x, d]) => s + x * (max - d + 1), 0)
  },
  PeakStack: class {
    constructor() { this.s = [] }
    push(x) { this.s.push(x) }
    pop() { return this.s.pop() }
    top() { return this.s[this.s.length - 1] }
    peekMax() { return Math.max(...this.s) }
    popMax() { const m = this.peekMax(); this.s.splice(this.s.lastIndexOf(m), 1); return m }
  },
  findTraceable(board, words) {
    const R = board.length, C = board[0].length
    const can = (w) => {
      const used = new Set()
      const dfs = (r, c, i) => {
        if (board[r]?.[c] !== w[i] || used.has(r * C + c)) return false
        if (i === w.length - 1) return true
        used.add(r * C + c)
        const hit = dfs(r + 1, c, i + 1) || dfs(r - 1, c, i + 1) || dfs(r, c + 1, i + 1) || dfs(r, c - 1, i + 1)
        used.delete(r * C + c)
        return hit
      }
      for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (dfs(r, c, 0)) return true
      return false
    }
    return [...new Set(words)].filter(can).sort()
  },
  flattenKeys(record) {
    const out = {}
    const walk = (v, prefix) => {
      if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, prefix ? `${prefix}.${k}` : k)
      else out[prefix] = v
    }
    walk(record, '')
    return out
  },
  Cart: class {
    constructor() { this.items = new Map(); this.coupon = 0 }
    add(sku, qty, price) { const it = this.items.get(sku) || { qty: 0, price }; it.qty += qty; this.items.set(sku, it) }
    remove(sku, qty) { const it = this.items.get(sku); if (!it) return 0; it.qty = Math.max(0, it.qty - qty); if (!it.qty) this.items.delete(sku); return it.qty }
    applyCoupon(p) { this.coupon = p }
    total() { let t = 0; for (const it of this.items.values()) t += it.qty * it.price; t = Math.floor((t * (100 - this.coupon)) / 100); this.coupon = 0; return t }
  },
  HitCounter: class {
    constructor(w) { this.w = w; this.q = [] }
    hit(ts) { this.q.push(ts) }
    count(ts) { while (this.q.length && this.q[0] <= ts - this.w) this.q.shift(); return this.q.length }
  },
  Ledger: class {
    constructor(b) { this.b = [...b] }
    valid(a) { return Number.isInteger(a) && a >= 0 && a < this.b.length }
    deposit(a, x) { if (!this.valid(a)) return false; this.b[a] += x; return true }
    withdraw(a, x) { if (!this.valid(a) || this.b[a] < x) return false; this.b[a] -= x; return true }
    transfer(f, t, x) { if (!this.valid(f) || !this.valid(t) || this.b[f] < x) return false; this.b[f] -= x; this.b[t] += x; return true }
    balance(a) { return this.valid(a) ? this.b[a] : -1 }
  },
  PriceBook: class {
    constructor() { this.m = new Map() }
    set(k, v, ts) { const l = this.m.get(k) || []; if (l.length && l[l.length - 1][0] === ts) l[l.length - 1][1] = v; else l.push([ts, v]); this.m.set(k, l) }
    get(k, ts) {
      const l = this.m.get(k) || []
      let lo = 0, hi = l.length
      while (lo < hi) { const mid = (lo + hi) >> 1; if (l[mid][0] <= ts) lo = mid + 1; else hi = mid }
      return lo ? l[lo - 1][1] : null
    }
  },
  buildThread(comments) {
    const kids = new Map()
    for (const c of comments) { const k = c.parent ?? 'root'; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(c) }
    const build = (k) => (kids.get(k) || []).sort((a, b) => b.score - a.score || a.id - b.id).map((c) => ({ id: c.id, children: build(c.id) }))
    return build('root')
  },
  Limiter: class {
    constructor(rules) { this.rules = rules; this.logs = new Map() }
    allow(user, api, ts) {
      const rule = this.rules[api]
      if (!rule) return true
      const [limit, w] = rule
      const key = user + '\u0000' + api
      const log = this.logs.get(key) || []
      while (log.length && log[0] + w <= ts) log.shift()
      if (log.length >= limit) return false
      log.push(ts)
      this.logs.set(key, log)
      return true
    }
  },
  ladderSteps(start, goal, dict) {
    const words = new Set(dict)
    if (start === goal) return 1
    if (!words.has(goal)) return 0
    let frontier = [start], steps = 1
    const seen = new Set([start])
    while (frontier.length) {
      steps++
      const next = []
      for (const w of frontier) for (let i = 0; i < w.length; i++) for (let c = 97; c < 123; c++) {
        const cand = w.slice(0, i) + String.fromCharCode(c) + w.slice(i + 1)
        if (!words.has(cand) || seen.has(cand)) continue
        if (cand === goal) return steps
        seen.add(cand)
        next.push(cand)
      }
      frontier = next
    }
    return 0
  },
  Table: class {
    constructor() { this.buckets = Array.from({ length: 8 }, () => []); this.n = 0 }
    idx(k, len = this.buckets.length) { let h = 2166136261; for (const ch of k) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) } return (h >>> 0) % len }
    put(k, v) {
      const b = this.buckets[this.idx(k)]
      const e = b.find((x) => x[0] === k)
      if (e) { e[1] = v; return }
      b.push([k, v]); this.n++
      if (this.n / this.buckets.length > 0.75) {
        const old = this.buckets.flat()
        this.buckets = Array.from({ length: this.buckets.length * 2 }, () => [])
        for (const [kk, vv] of old) this.buckets[this.idx(kk)].push([kk, vv])
      }
    }
    get(k) { const e = this.buckets[this.idx(k)].find((x) => x[0] === k); return e ? e[1] : null }
    remove(k) { const b = this.buckets[this.idx(k)]; const i = b.findIndex((x) => x[0] === k); if (i < 0) return false; b.splice(i, 1); this.n--; return true }
    size() { return this.n }
  },
}
