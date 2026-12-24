// The paper transition itself, loaded on demand by ./index.ts. Raw WebGL2, no scene library.
//
// 1. The visible viewport of the old page is painted into a canvas (lib/paint, the site's own capture, the glass lens uses it too)
//    over the backdrop, and laid on a coarse sheet in a fixed canvas over the page, at exactly the page's pixels.
// 2. The router renders the new page underneath at once; it is shown, live, as soon as it has committed.
// 3. The sheet crumples in one drop into a ball, landing like a bouncy ball, (drawn as unshaded line art: ink along the creases, a hard shadow
//    under it) while a fire eats it from the face. What burns lets go of a glyph in the site's monospace, in the page's colour and then
//    the fire's, an ember thrown out by the blast of the landing and carried off on swirling air (./embers.ts) until it goes out. The
//    sheet and the embers move every frame; the glyphs flicker on twos.
// The capture reads the page as laid out, a few tens of ms, and comes on top of PAPER_MS.
//
// Latency: a click must show something within a frame or two, so nothing that can be done before it waits for it. There is one stage
// for the life of the page: its context, programs (compiled in parallel, never polled into a stall) and pipelines are made on idle by
// prewarm(), and a run only sizes it and uploads the page. Nothing in the frame loop waits on the GPU: the burnt cells the embers
// start from come back through a pixel buffer a frame or so later (see readCells), never a blocking readPixels.
import { paintPage } from '@/lib/paint/page'
import { BACKDROP_DRAW } from '../backdrop/config'
import { IGNITE_MS, LEAD_MS, PAPER_ASH, PAPER_FPS, PAPER_MS } from './config'
import { type Blast, air, embers, seeded, spawn, STEP_MS, step } from './embers'
import { ASH_FS, EMBER_FS, EMBER_VS, QUAD_VS, SHEET_FS, SHEET_VS } from './shaders'
import { DROPS, FALL_MS, flickerAt, frameAt, type Frame, randomCrumple, waitingAt } from './timeline'

/** A sheet this small (a phone's) is drawn at 3 device pixels per CSS pixel, others at 2 at most: the page must not go soft as it lifts. */
const SHEET_PX = 4.2e6
/** The stage's buffer is kept between runs up to this many device pixels: a phone's is, a large screen's is made again. */
const KEEP_PX = 4.2e6
/** Cells along the sheet's long side: fine enough that the creases are lines and the paper between them curves. */
const CELLS = 128
/** A glyph cell, CSS px (the hero globe's cell). */
const GLYPH_W = 8
const GLYPH_H = 13
/** The glyphs of the burning edge, sparse to dense. */
const RAMP = '.:-=+*#%@'
/** The embers' glyphs, in tiers sparse to dense: each ember picks its own within its tier, so no two drift alike. */
const TIERS = ['.`\',', ':;-~^"', '=+!|/\\<>', '*()?{}[]', '#%&$', '@&#']
/** Every glyph drawn: the edge's ramp first, then the embers' (one atlas). */
const ATLAS = RAMP + [...new Set(TIERS.join(''))].join('')
const TIER_AT = TIERS.map((t) => [...t].map((c) => ATLAS.indexOf(c)))
/** The share of burnt cells that let go of an ember. */
const SPAWN = 0.4
/** How deep the burning edge of glyphs runs ahead of the fire, in burn units. */
const EDGE = 0.05
/** A burnt cell lets go of its ember while its burn is this fresh, in burn units, and again no sooner than this, ms. */
const FRESH = 0.3
const COOLDOWN_MS = 250
/** The shortest time between two copies of the burnt cells. */
const READ_EVERY_MS = 80
/** Nothing may hold the overlay longer than this. */
const WATCHDOG_MS = 8000
/** How long the waiting fringes take to settle once the drop leaves, ms. */
const SWING_OUT_MS = 120
/** The longest the drop waits for the new page's images on screen, ms. */
const IMAGES_MS = 120
const FOV = (32 * Math.PI) / 180
/** How far the page is lifted toward the camera before it crumples, as a share of the camera's distance: a little, about 5% larger,
 * so while the new route loads the old page overhangs every edge and still covers it all. */
const LIFT = 0.05

const mono = () => getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim() || 'ui-monospace, monospace'

/** The glyph strip, one cell per glyph, white on clear, in device px. */
function glyphAtlas(cw: number, ch: number) {
  const c = document.createElement('canvas')
  c.width = cw * ATLAS.length
  c.height = ch
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.font = `500 ${Math.round(ch * 0.86)}px ${mono()}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  for (let i = 0; i < ATLAS.length; i++) g.fillText(ATLAS[i], (i + 0.5) * cw, ch * 0.54)
  return c
}

const frame = () => new Promise<number>((r) => requestAnimationFrame(r))

function rgb(css: string): [number, number, number] {
  const c = document.createElement('canvas').getContext('2d')!
  c.fillStyle = css
  const v = c.fillStyle as string
  if (v.startsWith('#')) return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255) as [number, number, number]
  const m = v.match(/[\d.]+/g) ?? ['0', '0', '0']
  return [Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255]
}

/** Elements that are not part of the sheet: the nav (stays live on top), the overlay, the backdrop (drawn under the shot). */
function skip(el: Element, cs: CSSStyleDeclaration): boolean {
  if (el.classList.contains('nav-glass') || el.classList.contains('nav-scrim') || el.classList.contains('paper-overlay')) return true
  if (el.classList.contains('paper-grid__gl')) return true
  return cs.position === 'fixed' && !el.classList.contains('paper-grid')
}

/** How long a click waits at most for a picture that has to be fetched or rasterised again. prewarm has done the ones on screen. */
const PICTURES_MS = 100

/** The visible viewport as an opaque sheet: paper colour, the live backdrop frame, then the page. */
async function capture(w: number, h: number, scale: number): Promise<HTMLCanvasElement> {
  const out = document.createElement('canvas')
  out.width = Math.round(w * scale)
  out.height = Math.round(h * scale)
  const ctx = out.getContext('2d')!
  ctx.fillStyle = getComputedStyle(document.documentElement).backgroundColor || '#f4f1e8'
  ctx.fillRect(0, 0, out.width, out.height)
  const gl = document.querySelector<HTMLCanvasElement>('.paper-grid__gl[data-ready]')
  if (gl) {
    const r = gl.getBoundingClientRect()
    try {
      // drawn now, in this task: between its own draws its bitmap is the cleared one, opaque black
      gl.dispatchEvent(new Event(BACKDROP_DRAW))
      ctx.globalAlpha = Number(getComputedStyle(gl).opacity) || 1
      ctx.drawImage(gl, r.left * scale, r.top * scale, r.width * scale, r.height * scale)
    } catch {
      // a tainted or lost backdrop: the paper colour stands in
    }
    ctx.globalAlpha = 1
  }
  // the page as it is on screen now (lib/paint), pictures it has to fetch again given a moment at most
  return paintPage({ x: 0, y: 0, width: w, height: h, scale, skip, canvas: out, wait: PICTURES_MS })
}

function perspective(fov: number, aspect: number, near: number, far: number) {
  const f = 1 / Math.tan(fov / 2)
  const nf = 1 / (near - far)
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]
}

function rotation(x: number, y: number, z: number) {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)]
  // R = Rz * Ry * Rx, column-major
  return [cy * cz, cy * sz, -sy, sx * sy * cz - cx * sz, sx * sy * sz + cx * cz, sx * cy, cx * sy * cz + sx * sz, cx * sy * sz - sx * cz, cx * cy]
}

type Program = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }

/** Starts compiling and linking; asking for the result now would stall until the driver is done (see linked). */
function build(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    gl.attachShader(p, s)
  }
  gl.linkProgram(p)
  return p
}

function linked(gl: WebGL2RenderingContext, p: WebGLProgram): Program {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const logs = gl.getAttachedShaders(p)?.map((x) => gl.getShaderInfoLog(x)).join(' ') ?? ''
    throw new Error(`[paper] link: ${gl.getProgramInfoLog(p)} ${logs}`)
  }
  const u = new Proxy({} as Record<string, WebGLUniformLocation | null>, { get: (c, k: string) => (k in c ? c[k] : (c[k] = gl.getUniformLocation(p, k))) })
  return { p, u }
}

const idle = () => new Promise<void>((r) => ('requestIdleCallback' in window ? requestIdleCallback(() => r(), { timeout: 1000 }) : setTimeout(r, 30)))

/** A fixed jitter for a mesh vertex, -0.5 to 0.5. */
const jit = (i: number, j: number, k: number) => {
  const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453
  return s - Math.floor(s) - 0.5
}

function createStage() {
  const canvas = document.createElement('canvas')
  canvas.className = 'paper-overlay'
  canvas.setAttribute('aria-hidden', 'true')
  // a placeholder until a run sizes it: the full multisampled buffer is only held while one is on screen
  canvas.width = canvas.height = 1
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, depth: true, stencil: true })
  if (!gl) throw new Error('[paper] no WebGL2')
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  const building = [build(gl, SHEET_VS, SHEET_FS), build(gl, QUAD_VS, ASH_FS), build(gl, EMBER_VS, EMBER_FS)]
  let sheet!: Program
  let ash!: Program
  let ember!: Program
  let ready = false
  /** The programs, waiting for the driver if it is not done. */
  const link = () => {
    if (ready) return
    ;[sheet, ash, ember] = building.map((p) => linked(gl, p))
    ready = true
  }
  /** Resolves once the driver has compiled everything, without stalling on it. */
  const compiled = async () => {
    if (parallel) while (!lost() && building.some((p) => !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) await new Promise((r) => setTimeout(r, 30))
    else await idle()
  }
  const lost = () => gl.isContextLost()

  let w = 0
  let h = 0
  let dpr = 0
  let cw = 1
  let ch = 1
  let gridW = 1
  let gridH = 1

  const sheetVao = gl.createVertexArray()
  const sheetUv = gl.createBuffer()
  const sheetIdx = gl.createBuffer()
  let indices = 0
  const makeMesh = () => {
    // sheet mesh: a grid of uv, the inner vertices nudged off the grid so it does not read as one, the edges kept straight
    const cols = w >= h ? CELLS : Math.max(8, Math.round((CELLS * w) / h))
    const rows = w >= h ? Math.max(8, Math.round((CELLS * h) / w)) : CELLS
    const uv = new Float32Array((cols + 1) * (rows + 1) * 2)
    for (let j = 0, k = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++, k += 2) {
        const inner = i > 0 && i < cols && j > 0 && j < rows
        uv[k] = (i + (inner ? 0.35 * jit(i, j, 0) : 0)) / cols
        uv[k + 1] = (j + (inner ? 0.35 * jit(i, j, 1) : 0)) / rows
      }
    }
    const idx = new Uint16Array(cols * rows * 6)
    for (let j = 0, k = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const a = j * (cols + 1) + i
        const b = a + 1
        const c = a + cols + 1
        const d = c + 1
        // the diagonal alternates, so the triangles do not all lean one way
        idx.set((i + j) % 2 ? [a, c, b, b, c, d] : [a, c, d, a, d, b], k)
        k += 6
      }
    gl.bindVertexArray(sheetVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, sheetUv)
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW)
    // read at location 0 (SHEET_VS)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sheetIdx)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW)
    indices = idx.length
    gl.bindVertexArray(null)
  }
  const quadVao = gl.createVertexArray()
  gl.bindVertexArray(quadVao)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  // read at location 0 (QUAD_VS)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindVertexArray(null)

  const texture = (unit: number, src: TexImageSource, smooth: boolean) => {
    const t = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src)
    if (smooth) gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  }
  let page: WebGLTexture | null = null
  const setPage = (src: TexImageSource) => {
    if (page) gl.deleteTexture(page)
    page = texture(0, src, true)
  }

  // the glyphs, and one texel per glyph cell for what burnt under it (page colour, age); the cells get a depth buffer of their
  // own so the front of the ball wins over its back
  let glyphs: WebGLTexture | null = null
  let cells: WebGLTexture | null = null
  const cellsFb = gl.createFramebuffer()
  const cellsDepth = gl.createRenderbuffer()
  const makeCells = () => {
    if (glyphs) gl.deleteTexture(glyphs)
    if (cells) gl.deleteTexture(cells)
    glyphs = texture(2, glyphAtlas(cw, ch), false)
    cells = gl.createTexture()
    gl.activeTexture(gl.TEXTURE3)
    gl.bindTexture(gl.TEXTURE_2D, cells)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, gridW, gridH)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.bindFramebuffer(gl.FRAMEBUFFER, cellsFb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cells, 0)
    gl.bindRenderbuffer(gl.RENDERBUFFER, cellsDepth)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, gridW, gridH)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, cellsDepth)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  // the embers: a unit quad, and per ember its place, glyph and colour (7 floats)
  const emberVao = gl.createVertexArray()
  gl.bindVertexArray(emberVao)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const emberBuf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, emberBuf)
  for (const [loc, size, at] of [
    [1, 2, 0],
    [2, 1, 2],
    [3, 4, 3],
  ] as const) {
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 28, at * 4)
    gl.vertexAttribDivisor(loc, 1)
  }
  gl.bindVertexArray(null)

  let R = 1
  let D = 1
  let vp: number[] = []
  /** Everything that follows from the viewport and the pixel ratio. The canvas itself is sized by `begin`. */
  const measure = (nw: number, nh: number, ndpr: number) => {
    if (nw === w && nh === h && ndpr === dpr) return
    w = nw
    h = nh
    dpr = ndpr
    cw = Math.max(4, Math.round(GLYPH_W * dpr))
    ch = Math.max(6, Math.round(GLYPH_H * dpr))
    gridW = Math.ceil(Math.round(w * dpr) / cw)
    gridH = Math.ceil(Math.round(h * dpr) / ch)
    makeMesh()
    makeCells()
    read = new Uint8Array(gridW * gridH * 4)
    lastSpawn = new Float32Array(gridW * gridH)
    // the ball keeps the sheet area in mind, so a tall phone page still makes a loose, fist-sized wad
    R = Math.min(0.2 * Math.sqrt(w * h), 0.4 * Math.min(w, h))
    D = h / 2 / Math.tan(FOV / 2)
    vp = perspective(FOV, w / h, D * 0.1, D * 4)
    // view = translate(0, 0, -D): only the last column of the projection changes
    vp[12] += vp[8] * -D
    vp[13] += vp[9] * -D
    vp[14] += vp[10] * -D
    vp[15] += vp[11] * -D
  }

  // the site's palette, as the current theme sets it
  const palette = () => {
    const css = getComputedStyle(document.documentElement)
    const token = (name: string, fallback: string) => rgb(css.getPropertyValue(name).trim() || fallback)
    const paper = token('--paper', '#f4f1e8')
    const ink = token('--ink', '#18211b')
    const lum = (c: number[]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]
    return {
      paper,
      back: paper.map((c) => c * 0.97),
      hot: token('--presence-5', '#9a7a00'),
      flame: token('--presence-4', '#c9592a'),
      rose: token('--presence-6', '#b04462'),
      cool: token('--ink-faint', '#7f8777'),
      // char is the darker of paper and ink, whichever the theme makes it
      char: lum(ink) < lum(paper) ? ink : paper.map((c) => c * 0.6),
    }
  }
  let fire = palette()

  let drawing = 0
  /** The run on screen; a loop whose run is not this one any more has been ended. */
  let run = 0
  // this run's own crumple: which way it turns, twirls and gathers, and where its folds fall
  let crumple = randomCrumple()

  // the embers' sim: the blast from the middle of the ball as it lands, this run's air, and the burnt cells read back to spawn from
  let runSeed = 0
  let blast!: Blast
  const sparks = embers()
  const instances = new Float32Array(sparks.x.length * 7)
  let read = new Uint8Array(4)
  let lastSpawn = new Float32Array(1)
  let rand = seeded(1)
  let simMs = 0
  const freshMax = 64 + (191 * FRESH) / PAPER_ASH
  const resetSim = () => {
    sparks.n = 0
    lastSpawn.fill(-1e9)
    rand = seeded(runSeed + 1)
    simMs = 0
  }

  /** state: 0 the sheet, 1 the burn state per glyph cell, 2 the cast shadow. */
  const drawSheet = (s: Frame, state: 0 | 1 | 2) => {
    gl.useProgram(sheet.p)
    const u = sheet.u
    gl.uniform2f(u.u_size, w, h)
    gl.uniform1f(u.u_ball, s.ball)
    gl.uniform2f(u.u_seed, ...crumple.seed)
    gl.uniform1f(u.u_twirl, crumple.twirl)
    gl.uniform2f(u.u_lead, ...crumple.lead)
    gl.uniform1f(u.u_fold, s.fold)
    gl.uniform1f(u.u_R, R)
    // squash and stretch on screen, volume kept: wider and shorter when squished (rows of the column-major matrix)
    const sy = 1 - s.squash
    const sxz = 1 / Math.sqrt(sy)
    gl.uniformMatrix3fv(u.u_rot, false, rotation(...s.spin).map((v, i) => v * (i % 3 === 1 ? sy : sxz)))
    gl.uniform3f(u.u_center, 0, 0, R * 0.5 * s.ball + LIFT * D * s.lift)
    gl.uniformMatrix4fv(u.u_vp, false, vp)
    gl.uniform1i(u.u_a, 0)
    gl.uniform1f(u.u_burn, s.burn)
    gl.uniform1f(u.u_ash, PAPER_ASH)
    gl.uniform1f(u.u_edge, EDGE)
    gl.uniform1f(u.u_state, state)
    gl.uniform1f(u.u_shadow, state === 2 ? 1 : 0)
    // the floor the shadow falls on, behind the ball; it comes in as the sheet lifts off the page
    gl.uniform1f(u.u_floor, -0.55 * R * s.ball)
    // it comes in as the sheet lifts off the page, or gathers
    gl.uniform1f(u.u_shadowA, Math.max(0.14 * Math.min(1, s.ball / 0.3), 0.08 * s.lift))
    gl.uniform3fv(u.u_back, fire.back)
    gl.uniform3fv(u.u_char, fire.char)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, page)
    gl.bindVertexArray(sheetVao)
    gl.drawElements(gl.TRIANGLES, indices, gl.UNSIGNED_SHORT, 0)
  }

  /** The burn state per glyph cell, into `cells`; read back into `read`, waiting for the GPU, when asked (scrubbing only). */
  const burnCells = (s: Frame, readBack: boolean) => {
    gl.disable(gl.BLEND)
    gl.enable(gl.DEPTH_TEST)
    gl.bindFramebuffer(gl.FRAMEBUFFER, cellsFb)
    gl.viewport(0, 0, gridW, gridH)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    drawSheet(s, 1)
    if (readBack) gl.readPixels(0, 0, gridW, gridH, gl.RGBA, gl.UNSIGNED_BYTE, read)
    if (queue && !fence && performance.now() - readAt > READ_EVERY_MS) queueRead()
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  // The live run reads the cells without waiting: the copy goes into a pixel buffer behind the frame's own drawing, and is fetched
  // on a later frame once its fence has passed. An ember then leaves its cell a frame or two after it burnt, at the place it burnt.
  // Each copy gets a buffer of its own: Chrome keeps a copy of a buffer on our side only until it is written a second time, and
  // without it the fetch waits for the GPU after all. And not every frame: a cell stays fresh for much longer than READ_EVERY_MS.
  let pbo: WebGLBuffer | null = null
  let fence: WebGLSync | null = null
  let queue = false
  let readAt = 0
  const queueRead = () => {
    readAt = performance.now()
    pbo = gl.createBuffer()
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo)
    gl.bufferData(gl.PIXEL_PACK_BUFFER, read.length, gl.STREAM_READ)
    gl.readPixels(0, 0, gridW, gridH, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  }
  const dropRead = () => {
    if (fence) gl.deleteSync(fence)
    if (pbo) gl.deleteBuffer(pbo)
    fence = pbo = null
  }
  /** True when a new copy of the cells has landed in `read`. */
  const fetchRead = () => {
    if (!fence || gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo)
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, read)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    dropRead()
    return true
  }

  /** Every freshly burnt cell in `read` lets go of its ember, at `t`. */
  const release = (t: number) => {
    const paper = fire.paper
    for (let j = 0, k = 0; j < gridH; j++)
      for (let i = 0; i < gridW; i++, k++) {
        const a = read[k * 4 + 3]
        if (a < 64 || a > freshMax || t - lastSpawn[k] < COOLDOWN_MS) continue
        lastSpawn[k] = t
        if (rand() > SPAWN) continue
        const rgb: [number, number, number] = [read[k * 4] / 255, read[k * 4 + 1] / 255, read[k * 4 + 2] / 255]
        // where it burnt through text (anything well off the paper colour) it starts in that colour
        const off = Math.hypot(rgb[0] - paper[0], rgb[1] - paper[1], rgb[2] - paper[2])
        const ink = Math.min(1, Math.max(0, (off - 0.15) / 0.25))
        spawn(sparks, blast, (i + rand()) * cw, (j + rand()) * ch, t, PAPER_MS - 20, rgb, ink, rand)
      }
  }

  /** Runs the embers on to `ms` in fixed steps. Live, the cells come from the last copy that has landed; a scrub (`exact`) reads
   * them at every step, so it replays the same whatever the display did. */
  const advance = (ms: number, exact = false) => {
    if (!exact && fetchRead()) release(Math.max(simMs, 1))
    while (simMs + STEP_MS <= ms) {
      const t = simMs + STEP_MS
      // cells are freshly burnt only while the front crosses the sheet and a little after
      if (exact) {
        const s = frameAt(t / PAPER_MS, crumple)
        if (s.burn > 0 && s.burn < 1 + FRESH) {
          burnCells(s, true)
          release(t)
        }
      }
      step(sparks, blast, t, STEP_MS)
      simMs = t
    }
  }

  const mix3 = (a: number[], b: number[], k: number) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  /** Hot to cold in the site's palette (the theme's own values, so it reads on the paper in light and in dark): gold, rust, rose,
   * then the faint ink of ash. */
  const emberColor = (u: number) => mix3(mix3(mix3(fire.hot, fire.flame, smooth(0.05, 0.3, u)), fire.rose, smooth(0.3, 0.65, u)), fire.cool, smooth(0.65, 0.95, u))

  const drawEmbers = () => {
    const e = sparks
    for (let i = 0; i < e.n; i++) {
      const u = Math.min(1, (simMs - e.born[i]) / e.life[i])
      const h = Math.sin((e.seed[i] * 917.3 + drawing * 1.31) * 12.9898) * 43758.5453
      const flick = (h - Math.floor(h) - 0.5) * 1.6
      const tier = TIER_AT[Math.min(TIERS.length - 1, Math.max(0, Math.round((1 - u) * (1 - u) * (TIERS.length - 1) + flick)))]
      // its own glyph in the tier, now and then another on the flicker
      const g = tier[Math.floor((e.seed[i] * 7919 + (h - Math.floor(h) > 0.8 ? drawing : 0)) % tier.length)]
      // it starts as the page it burnt from (text keeps its colour a little longer), then heats into the fire's colours
      const c = mix3(emberColor(u), [e.r[i], e.g[i], e.b[i]], 1 - smooth(0.04 + 0.06 * e.ink[i], 0.24 + 0.08 * e.ink[i], u))
      const alpha = 1 - smooth(0.7, 1, u)
      instances.set([e.x[i], e.y[i], g, c[0] * alpha, c[1] * alpha, c[2] * alpha, alpha], i * 7)
    }
    gl.useProgram(ember.p)
    gl.uniform2f(ember.u.u_canvas, canvas.width, canvas.height)
    gl.uniform2i(ember.u.u_cellPx, cw, ch)
    gl.uniform1i(ember.u.u_glyphs, 2)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, glyphs)
    gl.bindVertexArray(emberVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, emberBuf)
    gl.bufferData(gl.ARRAY_BUFFER, instances.subarray(0, e.n * 7), gl.STREAM_DRAW)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, e.n)
  }

  const draw = (s: Frame, live = false) => {
    const lit = s.burn > -EDGE
    // cells are freshly burnt only while the front crosses the sheet and a little after
    queue = live && s.burn > 0 && s.burn < 1 + FRESH
    if (lit) burnCells(s, false)
    queue = false
    gl.disable(gl.BLEND)
    gl.enable(gl.DEPTH_TEST)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT)
    if (s.ball > 0 || s.lift > 0) {
      // the shadow first, under the sheet: one flat tone, each pixel darkened once however many folds land on it
      gl.disable(gl.DEPTH_TEST)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.enable(gl.STENCIL_TEST)
      gl.stencilFunc(gl.EQUAL, 0, 0xff)
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR)
      drawSheet(s, 2)
      gl.disable(gl.STENCIL_TEST)
      gl.disable(gl.BLEND)
      gl.enable(gl.DEPTH_TEST)
    }
    drawSheet(s, 0)
    if (lit) {
      // the burning edge and the embers over everything, in front of what is left of the sheet
      gl.disable(gl.DEPTH_TEST)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.useProgram(ash.p)
      gl.uniform1i(ash.u.u_cells, 3)
      gl.uniform1i(ash.u.u_glyphs, 2)
      gl.uniform2i(ash.u.u_cellPx, cw, ch)
      gl.uniform1i(ash.u.u_count, RAMP.length)
      gl.uniform1f(ash.u.u_drawing, drawing)
      gl.uniform3fv(ash.u.u_hot, fire.hot)
      gl.uniform3fv(ash.u.u_flame, fire.flame)
      gl.uniform3fv(ash.u.u_char, fire.char)
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, glyphs)
      gl.activeTexture(gl.TEXTURE3)
      gl.bindTexture(gl.TEXTURE_2D, cells)
      gl.bindVertexArray(quadVao)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      if (sparks.n > 0) drawEmbers()
      gl.disable(gl.BLEND)
    }
    gl.bindVertexArray(null)
  }

  /** Where the clock waits for a slow route: the lead-in's end, or just before the fire catches if that is earlier. */
  const HOLD_MS = Math.min(LEAD_MS, IGNITE_MS - 1)

  /** Plays the whole animation, drawn every frame. In development `window.__paperHold = <0 to 1>` stops it there, for screenshots,
   * and `window.__paperScrub(T)` then draws any other point of it. The drop waits in the lead-in, before the fire catches, until `ready` resolves
   * (the new route has committed under the sheet). */
  const play = async (ready: Promise<unknown>) => {
    const mine = run
    const hold = process.env.NODE_ENV !== 'production' ? (window as { __paperHold?: number }).__paperHold : undefined
    let loaded = false
    void ready.then(() => (loaded = true))
    let t0 = performance.now()
    // how long the drop has waited for the route, and how far into the drop the waiting swing has eased out
    let waited = 0
    let leftAt = 0
    for (;;) {
      const now = await frame()
      if (run !== mine || lost()) return
      // still loading: the clock stops in the lead-in just short of the fire catching (it would hold a half-burnt sheet after that),
      // the sheet held before the drop, its fringes working
      if (!loaded && now - t0 > HOLD_MS) {
        waited += now - t0 - HOLD_MS
        t0 = now - HOLD_MS
        leftAt = now
      }
      const ms = Math.min(now - t0, PAPER_MS)
      const fade = waited > 0 ? Math.max(0, 1 - (now - leftAt) / SWING_OUT_MS) : 0
      const at = (T: number) => (fade > 0 ? waitingAt(frameAt(T, crumple), waited + (now - leftAt), fade * fade * (3 - 2 * fade)) : frameAt(T, crumple))
      const T = ms / PAPER_MS
      if (hold != null && T >= hold) {
        // the embers are a sim: a held or scrubbed point replays it from the start
        const show = (T: number) => {
          resetSim()
          advance(T * PAPER_MS, true)
          drawing = flickerAt(T * PAPER_MS, PAPER_FPS)
          draw(frameAt(T, crumple))
        }
        show(hold)
        ;(window as { __paperScrub?: (T: number) => void }).__paperScrub = show
        // held for inspection until the page is reloaded, or the next navigation takes over
        while (run === mine) await frame()
        return
      }
      advance(ms)
      drawing = flickerAt(ms, PAPER_FPS)
      draw(at(T), true)
      if (T >= 1) return
    }
  }

  /**
   * Sizes the canvas. That makes the browser wait for whatever the GPU still has to do, so it is never done twice, and a buffer of up
   * to KEEP_PX (a phone's) is kept from one run to the next, until the tab is hidden (see `letGo`).
   */
  const resize = (nw: number, nh: number) => {
    if (canvas.width !== nw) canvas.width = nw
    if (canvas.height !== nh) canvas.height = nh
  }
  /** Gives the big buffer back, unless a run is on screen or about to be. */
  const letGo = (hidden = false) => {
    if (run % 2 || armed) return
    if (hidden || canvas.width * canvas.height > KEEP_PX) resize(1, 1)
  }

  /** The run is over: off the page, its texture let go of; the context and its programs stay for the next one. */
  const end = () => {
    run++
    canvas.remove()
    dropRead()
    if (page) gl.deleteTexture(page)
    page = null
    letGo()
  }

  /** A run begins: the canvas takes the viewport's size, and a crumple, a palette and an air of its own. */
  const begin = (nw: number, nh: number, ndpr: number) => {
    if (run % 2) end()
    link()
    measure(nw, nh, ndpr)
    resize(Math.round(w * dpr), Math.round(h * dpr))
    run++
    fire = palette()
    crumple = randomCrumple()
    runSeed = Math.floor(Math.random() * 2 ** 31)
    const scale = Math.min(canvas.width, canvas.height)
    blast = { cx: canvas.width / 2, cy: canvas.height / 2, at: DROPS[0].at + FALL_MS, scale, waves: air(scale, seeded(runSeed)) }
    dropRead()
    resetSim()
  }

  /** Draws every pass once, small and out of sight: drivers build the pipeline at the first draw, not at the link, and that must not
   * be the first click's. */
  const rehearse = async (nw: number, nh: number, ndpr: number) => {
    link()
    measure(nw, nh, ndpr)
    if (run % 2 || armed) return // one is on screen (begin and end each count one)
    resize(16, 16)
    const blank = document.createElement('canvas')
    blank.width = blank.height = 4
    blank.getContext('2d')!.fillRect(0, 0, 4, 4)
    setPage(blank)
    blast = { cx: 8, cy: 8, at: 0, scale: 16, waves: air(16, seeded(1)) }
    resetSim()
    spawn(sparks, blast, 8, 8, 0, PAPER_MS, [0, 0, 0], 1, rand)
    draw(frameAt(0, crumple))
    draw(frameAt((IGNITE_MS + 120) / PAPER_MS, crumple))
    resetSim()
    if (page) gl.deleteTexture(page)
    page = null
    // the pipelines are being built now, for up to a second: the canvas is left alone until that is done
    const built = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
    while (built && !lost() && gl.getSyncParameter(built, gl.SYNC_STATUS) !== gl.SIGNALED) await new Promise((r) => setTimeout(r, 50))
    gl.deleteSync(built)
    await idle()
    if (run % 2 || armed) return
    const big = Math.round(w * dpr) * Math.round(h * dpr) > KEEP_PX
    resize(big ? 1 : Math.round(w * dpr), big ? 1 : Math.round(h * dpr))
  }

  document.addEventListener('visibilitychange', () => {
    if (lost()) return
    if (document.hidden) letGo(true)
    else if (ready && !(run % 2) && w && Math.round(w * dpr) * Math.round(h * dpr) <= KEEP_PX) void idle().then(() => run % 2 || resize(Math.round(w * dpr), Math.round(h * dpr)))
  })

  return { canvas, setPage, draw, play, begin, end, rehearse, compiled, lost, linked: () => ready }
}

/** The one stage. Made on idle (prewarm), or by the first run if that comes sooner; made again if its context is ever lost. */
let stage: ReturnType<typeof createStage> | null = null
const theStage = () => (stage && !stage.lost() ? stage : (stage = createStage()))

const pixelRatio = () => Math.min(devicePixelRatio || 1, document.documentElement.clientWidth * innerHeight * 9 <= SHEET_PX ? 3 : 2)

/** Gets everything a run needs ready while the page is idle: the context, the programs, the pipelines, the glyphs' font. */
export function prewarm(): Promise<void> {
  return (warming ??= warmUp().finally(() => (warming = null)))
}
let warming: Promise<void> | null = null

async function warmUp(): Promise<void> {
  const s = theStage()
  await Promise.all([s.compiled(), document.fonts?.load(`500 13px ${mono()}`).catch(() => undefined)])
  await idle()
  if (s === stage && !s.lost()) await s.rehearse(document.documentElement.clientWidth, innerHeight, pixelRatio())
  await idle()
  await prepare()
}

/** Has the pictures the capture of this page needs (its svgs, as images) rasterised ahead of the click. Nothing is drawn. */
export async function prepare(): Promise<void> {
  if (current) return
  await paintPage({ x: 0, y: 0, width: document.documentElement.clientWidth, height: innerHeight, scale: 1, skip, dry: true })
}

/** Resolves in a task of its own after the next frame has been drawn. */
const painted = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)))

/** Resolves once the images on screen in the new page have loaded and decoded, or after IMAGES_MS at most. */
function imagesOnScreen(): Promise<void> {
  const shown = [...document.images].filter((img) => {
    const r = img.getBoundingClientRect()
    return r.bottom > 0 && r.top < innerHeight && r.width > 0 && !img.complete
  })
  const all = Promise.all(shown.map((img) => img.decode().catch(() => undefined)))
  return Promise.race([all.then(() => undefined), new Promise<void>((r) => setTimeout(r, IMAGES_MS))])
}

/** Ends the transition on screen, if any, at once: a newer navigation takes over from it. */
let current: (() => void) | null = null

/** The page as it was at the first sign of a click (a hover that stays, a press), its sheet already on the GPU: the click itself then
 * has only a canvas to append. Good for that link (its hover look is on
 * the sheet), page, scroll and size, and for ARM_MS, so what is on the sheet is what is on screen. */
type Armed = { link: Element; w: number; h: number; dpr: number; x: number; y: number; path: string; at: number; done: Promise<void>; ready: boolean }
let armed: Armed | null = null
let disarm = 0
const ARM_MS = 2500

const fits = (a: Armed | null): a is Armed =>
  a !== null &&
  performance.now() - a.at < ARM_MS &&
  a.w === document.documentElement.clientWidth &&
  a.h === innerHeight &&
  a.dpr === pixelRatio() &&
  a.x === scrollX &&
  a.y === scrollY &&
  a.path === location.pathname

/** The programs are linked: a run would not wait for the driver. A click that comes sooner navigates without the effect. */
export const canRun = () => stage !== null && !stage.lost() && stage.linked()

/** Captures the page for a click that is likely. Does nothing while a transition is on screen or a fitting capture is at hand. */
export function arm(link: Element): void {
  if (current || !canRun() || (fits(armed) && armed.link === link)) return
  const s = theStage()
  const w = document.documentElement.clientWidth
  const h = innerHeight
  const dpr = pixelRatio()
  const a: Armed = { link, w, h, dpr, x: scrollX, y: scrollY, path: location.pathname, at: performance.now(), done: Promise.resolve(), ready: false }
  armed = a
  a.done = capture(w, h, dpr)
    .then((page) => {
      if (armed !== a) return
      s.begin(w, h, dpr)
      s.setPage(page)
      s.draw(frameAt(0))
      a.ready = true
    })
    .catch(() => void (armed === a && (armed = null)))
  // no click came: give the buffers back
  clearTimeout(disarm)
  disarm = window.setTimeout(stale, ARM_MS + 100)
}

/** The page is about to change under the capture (a press or a key somewhere else), or its time is up: lets it and its buffers go. */
export function stale(): void {
  clearTimeout(disarm)
  if (!armed) return
  armed = null
  if (!current) stage?.end()
}

/** Runs the whole transition; `go` performs the navigation and resolves once the new route has committed. A transition started
 * while another is on screen ends that one first, and captures the page as it then is. */
export async function runPaper(go: () => Promise<void> | void): Promise<void> {
  current?.()
  // superseded while it captures: the newer navigation is the one that happens, this one never goes
  let superseded = false
  current = () => (superseded = true)
  const root = document.documentElement
  const w = root.clientWidth
  const h = innerHeight
  const dpr = pixelRatio()
  const t0 = performance.now()
  // the sheet made ready at the press, or on the hover before it, or else made now
  const early = fits(armed) ? armed : null
  let old: HTMLCanvasElement | null = null
  if (early && !early.ready) await early.done
  const usable = early?.ready && armed === early
  armed = null
  clearTimeout(disarm)
  try {
    if (!usable) old = await capture(w, h, dpr)
  } catch (err) {
    if (!superseded) current = null
    throw err
  }
  const t1 = performance.now()
  if (superseded) return
  const stage = theStage()
  const held = process.env.NODE_ENV !== 'production' && (window as { __paperHold?: number }).__paperHold != null
  const watchdog = held ? 0 : window.setTimeout(() => finish(), WATCHDOG_MS)
  let done = false
  function finish() {
    if (done) return
    done = true
    if (current === finish) current = null
    clearTimeout(watchdog)
    // the burn is this route change's transition: the fade-up a navigation without a view transition gets (data-fade, set by
    // CardTransitions in the commit, often after `go` resolves) must not start now that the page is up, or it pops out and in
    root.removeAttribute('data-fade')
    root.removeAttribute('data-paper')
    stage.end()
  }
  current = finish
  try {
    if (old) {
      stage.begin(w, h, dpr)
      stage.setPage(old)
    }
    // (again if it was armed: what a canvas off the page has drawn need not survive until it is on it)
    stage.draw(frameAt(0))
    document.body.appendChild(stage.canvas)
    // the old page goes under the sheet at once; the new one shows through as soon as it has committed
    root.setAttribute('data-paper', 'hide')
    // the sheet is on screen before the router starts to render: that is a long task on a phone, and must not hold the first frame
    const nav = painted().then(go).then(() => {
      if (!done) root.setAttribute('data-paper', '')
    })
    // the drop leaves once the new route has committed (its data loaded) and the images it shows have come in
    let loaded = nav.then(() => new Promise(requestAnimationFrame)).then(imagesOnScreen)
    if (process.env.NODE_ENV !== 'production') {
      // in development `localStorage.paperSlow = <ms>` makes every route that much slower to load, to watch the drop wait for it
      let slow = 0
      try {
        slow = Number(localStorage.getItem('paperSlow')) || 0
      } catch {
        // no storage: no delay
      }
      if (slow > 0) loaded = loaded.then(() => new Promise((r) => setTimeout(r, slow)))
    }
    if (process.env.NODE_ENV !== 'production') console.info(`[paper] capture ${(t1 - t0).toFixed(0)}ms`)
    await stage.play(loaded)
    await nav
  } finally {
    finish()
  }
}
