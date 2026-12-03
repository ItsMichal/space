// Pre-renders every social card into dist/ after `astro build`:
//   dist/og/<id>.png     1200x630  link previews (Open Graph / X / iMessage / Slack / Discord / WhatsApp / LinkedIn)
//   dist/share/<id>.png  1080x1350 the image the Share button sends (portrait, fits feeds and stories)
// plus the favicons. Every image carries the glizzy.halmic.com watermark. Black on white; the Noto hot dog is the only colour.
// Run with: node scripts/cards.ts  (Node 22.18+ strips the types)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { companies, combos, views, viewCard, viewLabel, HOST, metric, unit, count, cardId, type Company, type MetricId, type UnitId, type View } from '../src/lib/glizzy.ts';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
if (!fs.existsSync(dist)) throw new Error('dist/ missing: run `astro build` first');

// ---- fonts (satori reads woff, not woff2) ----
const fontFile = (w: number) => fs.readFileSync(require.resolve(`@fontsource/inter-tight/files/inter-tight-latin-${w}-normal.woff`));
const fonts = ([400, 600, 700, 800] as const).map((weight) => ({ name: 'Inter Tight', data: fontFile(weight), weight, style: 'normal' as const }));

// ---- emoji: Noto Emoji (Apache 2.0) from @iconify-json/noto ----
const noto = require('@iconify-json/noto/icons.json');
const notoChars: Record<string, string> = require('@iconify-json/noto/chars.json');
function emojiSvg(segment: string): string | undefined {
  const cps = [...segment].map((ch) => ch.codePointAt(0)!.toString(16)).filter((c) => c !== 'fe0f');
  const name = notoChars[cps.join('-')] ?? notoChars[[...segment].map((ch) => ch.codePointAt(0)!.toString(16)).join('-')];
  const icon = name && (noto.icons[name] ?? noto.icons[noto.aliases?.[name]?.parent]);
  if (!icon) return undefined;
  const w = icon.width ?? noto.width ?? 128;
  const h = icon.height ?? noto.height ?? 128;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${icon.left ?? 0} ${icon.top ?? 0} ${w} ${h}">${icon.body}</svg>`;
}
const svgUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const loadAdditionalAsset = async (code: string, segment: string) => {
  if (code !== 'emoji') return [];
  const svg = emojiSvg(segment);
  return svg ? svgUri(svg) : '';
};

// ---- a tiny hyperscript for satori ----
type Node = { type: string; props: Record<string, unknown> };
type Child = Node | string | false | null | undefined;
function h(type: string, style: Record<string, unknown>, ...children: Child[]): Node {
  const kids = children.filter((c) => c !== false && c != null && c !== '') as (Node | string)[];
  // satori merges sibling strings into one text run, so give each its own box when there are several
  const boxed = kids.length > 1 ? kids.map((k) => (typeof k === 'string' ? { type: 'span', props: { children: k } } : k)) : kids;
  return { type, props: { style: { display: 'flex', ...style }, children: boxed.length === 1 ? boxed[0] : boxed } };
}

const C = { bg: '#ffffff', ink: '#0a0a0a', muted: '#767676' };
const DOG = svgUri(emojiSvg('🌭')!);

async function render(node: Node, width: number, height: number, out: string) {
  const svg = await satori(node as never, { width, height, fonts, loadAdditionalAsset });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: false } }).render().asPng();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, png);
  return png.length;
}

// ---- pieces ----
const img = (size: number, style: Record<string, unknown> = {}): Node => ({ type: 'img', props: { src: DOG, width: size, height: size, style: { flexShrink: 0, ...style } } });
/** one hot dog cut to a fraction of its width (the last, partial year) */
const dog = (size: number, frac = 1) =>
  frac >= 1 ? img(size) : h('div', { width: Math.max(2, Math.round(size * frac)), height: size, overflow: 'hidden', flexShrink: 0 }, img(size));
const ghost = (size: number) => img(size, { opacity: 0.12 });

/** every year of hot dog sales as one dog, sized to fill a w x h box; ghosts when negative; past 300, each dog is 10^k years */
function grid(n: number, w: number, hgt: number, max: number) {
  const a = Math.abs(n);
  const ghosted = n <= 0;
  const one = (s: number, f = 1) => (ghosted ? h('div', { opacity: 0.14, flexShrink: 0 }, dog(s, f)) : dog(s, f));
  if (a < 1) return h('div', { width: w, height: hgt, alignItems: 'center', justifyContent: 'flex-start' }, a === 0 ? ghost(max) : one(max, a));
  const per = a > 300 ? 10 ** Math.ceil(Math.log10(a / 300)) : 1;
  const k = a / per;
  const cnt = Math.ceil(k - 0.02);
  const gap = 0.08;
  let s = max;
  for (; s > 8; s--) {
    const cols = Math.floor((w + s * gap) / (s * (1 + gap)));
    if (Math.ceil(cnt / cols) * s * (1 + gap) <= hgt) break;
  }
  const whole = Math.floor(k);
  const part = k - whole;
  return h('div', { width: w, flexWrap: 'wrap', gap: Math.round(s * gap), alignContent: 'flex-start' }, ...Array.from({ length: whole }, () => one(s)), part > 0.02 && one(s, part));
}

const fit = (text: string, base: number, width: number) => Math.min(base, Math.floor(width / (Math.max(text.length, 1) * 0.55)));
const mark = (size: number) => h('div', { fontSize: size, fontWeight: 600, color: C.muted, letterSpacing: '-0.01em' }, HOST);
const frame = (w: number, hgt: number, pad: number, ...children: Child[]) =>
  h('div', { width: w, height: hgt, boxSizing: 'border-box', background: C.bg, padding: pad, flexDirection: 'column', fontFamily: 'Inter Tight', color: C.ink, position: 'relative' }, ...children);
const name = (c: Company, base: number, width: number) => h('div', { fontSize: fit(c.name, base, width), fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.1 }, c.name);
const sub = (text: string, size: number) => h('div', { fontSize: size, fontWeight: 600, color: C.muted, letterSpacing: '-0.015em', marginTop: size * 0.3 }, text);
const big = (text: string, size: number, width: number) => {
  const fs = Math.min(size, Math.floor(width / (text.length * 0.6)));
  return h('div', { alignItems: 'flex-end', gap: fs * 0.08 }, h('div', { fontSize: fs, fontWeight: 800, letterSpacing: '-0.06em', lineHeight: 0.82 }, text), img(Math.round(fs * 0.42), { marginBottom: fs * 0.02 }));
};

type Combo = { m: MetricId; u: UnitId };
const figure = (c: Company, { m, u }: Combo) => {
  const d = metric(m).get(c);
  return { d, text: d ? count(d.v, unit(u)) : '?', n: d ? d.v / unit(u).per : null, caption: `${metric(m).noun} in ${unit(u).label}` };
};

// ---- cards ----
// Link preview: name, what is counted, the number; the hot dogs (or one big one) on the right; address bottom left.
function ogCompany(c: Company, k: Combo) {
  const f = figure(c, k);
  const right = unit(k.u).grid && f.n != null ? grid(f.n, 440, 502, 300) : h('div', { width: 440, height: 502, alignItems: 'center', justifyContent: 'center' }, f.d ? img(340) : ghost(340));
  return frame(
    1200,
    630,
    64,
    name(c, 60, 560),
    sub(f.caption, 28),
    h('div', { marginTop: 'auto', marginBottom: 56 }, big(f.text, 220, 600)),
    h('div', { position: 'absolute', left: 64, bottom: 52 }, mark(24)),
    h('div', { position: 'absolute', right: 64, top: 64, bottom: 64, width: 440, alignItems: 'center' }, right),
  );
}

// Share image: the page itself, poster sized.
function shareCompany(c: Company, k: Combo) {
  const f = figure(c, k);
  const below = unit(k.u).grid && f.n != null ? grid(f.n, 904, 600, 460) : h('div', { width: 904, height: 600, alignItems: 'center' }, f.d ? img(480) : ghost(480));
  return frame(
    1080,
    1350,
    88,
    name(c, 80, 900),
    sub(f.caption, 38),
    h('div', { marginTop: 36 }, big(f.text, 300, 860)),
    h('div', { marginTop: 64 }, below),
    h('div', { position: 'absolute', left: 88, bottom: 72 }, mark(34)),
  );
}

const title = (k: View, size: number) =>
  h(
    'div',
    { flexDirection: 'column' },
    viewLabel(k) && h('div', { fontSize: size * 0.36, fontWeight: 600, color: C.muted, letterSpacing: '-0.015em', marginBottom: size * 0.25 }, viewLabel(k)),
    h('div', { flexDirection: 'column', fontSize: size, fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1 }, `${metric(k.m).label} in`, unit(k.u).label),
  );

function ogHome(k: View) {
  return frame(1200, 630, 64, title(k, 84), h('div', { position: 'absolute', left: 64, bottom: 52 }, mark(24)), h('div', { position: 'absolute', right: 40, bottom: 0 }, img(380)));
}
function shareHome(k: View) {
  return frame(1080, 1350, 88, title(k, 116), h('div', { position: 'absolute', left: 88, bottom: 72 }, mark(34)), h('div', { position: 'absolute', right: 40, bottom: 120 }, img(760)));
}

// ---- icons ----
async function icons() {
  const svg = emojiSvg('🌭')!;
  fs.writeFileSync(path.join(dist, 'favicon.svg'), svg);
  for (const [name, size] of [['favicon-32.png', 32], ['apple-touch-icon.png', 180]] as const) {
    const pad = name.startsWith('apple') ? `<rect width="128" height="128" fill="${C.bg}"/><g transform="translate(16 16) scale(0.75)">` : '<g>';
    const s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${pad}${svg.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g></svg>`;
    fs.writeFileSync(path.join(dist, name), new Resvg(s, { fitTo: { mode: 'width', value: size } }).render().asPng());
  }
}

type Job = [string, () => Node, number, number];
const jobs: Job[] = [
  ...views.flatMap((k): Job[] => [
    [`og/${viewCard(k)}.png`, () => ogHome(k), 1200, 630],
    [`share/${viewCard(k)}.png`, () => shareHome(k), 1080, 1350],
  ]),
  ...combos.flatMap((k): Job[] => companies.flatMap((c): Job[] => [
    [`og/${cardId(c.slug, k.m, k.u)}.png`, () => ogCompany(c, k), 1200, 630],
    [`share/${cardId(c.slug, k.m, k.u)}.png`, () => shareCompany(c, k), 1080, 1350],
  ])),
];
await icons();
let total = 0;
for (const [file, make, w, hgt] of jobs) total += await render(make(), w, hgt, path.join(dist, file));
console.log(`cards: ${jobs.length} images, ${(total / 1024).toFixed(0)} KB total, + favicons`);
