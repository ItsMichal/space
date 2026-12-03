import data from '../data/data.json' with { type: 'json' };

type RawCompany = (typeof data.companies)[number];

export const HOTDOG = data.hotdog;
export const KALSHI = data.kalshi;
/** One glizzy: what Costco takes in from $1.50 hot dog combos in a year. */
export const G = HOTDOG.revenue;
export const SITE = 'https://glizzy.halmic.com';
export const HOST = 'glizzy.halmic.com';

export type Company = RawCompany & {
  /** revenue in glizzies (revenue / G) */
  mult: number;
  /** $1.50 combos needed to match the revenue */
  dogs: number;
  /** price-to-glizzy: valuation / G, i.e. years of hot dog money */
  pg: number | null;
  rank: number;
};

const FLAGS: Record<string, string> = {
  US: '🇺🇸', FR: '🇫🇷', CN: '🇨🇳', DE: '🇩🇪', GB: '🇬🇧', UK: '🇬🇧', CA: '🇨🇦', IL: '🇮🇱', JP: '🇯🇵', KR: '🇰🇷',
  SE: '🇸🇪', NL: '🇳🇱', IN: '🇮🇳', AE: '🇦🇪', CH: '🇨🇭', SG: '🇸🇬', NO: '🇳🇴', FI: '🇫🇮', ES: '🇪🇸', IT: '🇮🇹',
};
export const flag = (cc: string) => FLAGS[cc] ?? '🏳️';

export const companies: Company[] = data.companies
  .map((c) => ({ ...c, mult: c.revenue / G, dogs: c.revenue / HOTDOG.price, pg: c.valuation ? c.valuation / G : null, rank: 0 }))
  .sort((a, b) => b.mult - a.mult || (b.valuation ?? 0) - (a.valuation ?? 0))
  .map((c, i) => ({ ...c, rank: i + 1 }));

export const bySlug = (slug: string) => companies.find((c) => c.slug === slug);
export const below = companies.filter((c) => c.mult < 1);

// ---- formatting: short, tabular ----
const UNITS: [number, string][] = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
const trim = (s: string) => (s.includes('.') ? s.replace(/\.?0+$/, '') : s);
export function compact(n: number, digits = 3): string {
  const fmt = (q: number) => (q >= 100 ? String(Math.round(q)) : trim(q.toPrecision(digits)));
  if (n === 0) return '0';
  for (const [v, s] of UNITS) if (Math.abs(n) >= v) return `${fmt(n / v)}${s}`;
  return fmt(n);
}
export const usd = (n: number) => `$${compact(n)}`;

/** a multiple of the hot dog: 92×, 12.4×, 1.35×, 0.84× */
export function x(m: number): string {
  if (m === 0) return '0×';
  if (m >= 100) return `${Math.round(m).toLocaleString('en-US')}×`;
  if (m >= 10) return `${trim(m.toFixed(1))}×`;
  if (m >= 1) return `${trim(m.toFixed(2))}×`;
  return `${m >= 0.01 ? m.toFixed(2) : m.toPrecision(1)}×`;
}

/** the same number without the ×, for "136 🌭" */
export const num = (m: number) => x(m).slice(0, -1);

/** How long it takes to earn one glizzy (a year of hot dog money). */
export function pace(m: number): { value: string; unit: string } {
  if (m === 0) return { value: '∞', unit: 'years' };
  const days = 365 / m;
  if (days < 1) return { value: trim((days * 24).toPrecision(2)), unit: 'hours' };
  if (days < 365) return { value: trim(days.toPrecision(2)), unit: 'days' };
  return { value: trim((days / 365).toPrecision(2)), unit: 'years' };
}

export const month = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return m ? new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : ym;
};
export const side = (m: number) => (m >= 1 ? 'above' : 'below');

// ---- the two switches in the title: which AI figure, counted in which hot dog unit ----
type Extra = {
  profit?: number | null;
  profitAnnualized?: number | null;
  profitKind?: string | null;
  profitPeriod?: string | null;
  profitAsOf?: string | null;
  profitSource?: string | null;
  funding?: number | null;
  fundingAsOf?: string | null;
  fundingSource?: string | null;
};
export type MetricId = 'revenue' | 'profit' | 'valuation' | 'funding';
export type UnitId = 'hot-dogs' | 'combos' | 'days';
export type Metric = { id: MetricId; label: string; noun: string; get: (c: Company) => { v: number; asOf: string; src?: string | null; kind?: string } | null };
export type Unit = { id: UnitId; label: string; per: number; each: string; grid: boolean };

const ex = (c: Company) => c as Company & Extra;
export const METRICS: Metric[] = [
  { id: 'revenue', label: 'AI revenue', noun: 'revenue', get: (c) => ({ v: c.revenue, asOf: c.revenueAsOf, src: c.revenueSource, kind: `${c.revenueKind} revenue` }) },
  {
    id: 'profit',
    label: 'AI profit',
    noun: 'profit',
    get: (c) => {
      const e = ex(c);
      const v = e.profitAnnualized ?? e.profit;
      return v == null ? null : { v, asOf: e.profitAsOf ?? '', src: e.profitSource, kind: [e.profitKind, e.profitPeriod && e.profitAnnualized != null ? `${e.profitPeriod}, annualized` : e.profitPeriod].filter(Boolean).join(', ') };
    },
  },
  { id: 'valuation', label: 'AI valuations', noun: 'valuation', get: (c) => (c.valuation == null ? null : { v: c.valuation, asOf: c.valuationAsOf, src: c.valuationSource, kind: 'valuation' }) },
  { id: 'funding', label: 'AI funding', noun: 'funding raised', get: (c) => { const e = ex(c); return e.funding == null ? null : { v: e.funding, asOf: e.fundingAsOf ?? '', src: e.fundingSource, kind: 'funding raised' }; } },
];
export const UNITS_: Unit[] = [
  { id: 'hot-dogs', label: "Costco Hot Dogs' Revenue", per: G, each: 'a year of Costco hot dog sales', grid: true },
  { id: 'combos', label: '$1.50 combos', per: HOTDOG.price, each: 'one $1.50 hot dog and soda', grid: false },
  { id: 'days', label: 'hot dog days', per: G / 365, each: 'a day of Costco hot dog sales', grid: false },
];
/** metrics that have figures for at least a few companies (profit and funding wait on data) */
export const metrics = METRICS.filter((m) => companies.filter((c) => m.get(c)).length >= 5);
export const metric = (id: string) => METRICS.find((m) => m.id === id)!;
export const unit = (id: string) => UNITS_.find((u) => u.id === id)!;

/** path suffix for a combo; the defaults (revenue, hot dogs) are the bare path */
export const suffix = (m: MetricId, u: UnitId) => `${m === 'revenue' ? '' : `${m}/`}${u === 'hot-dogs' ? '' : `in-${u}/`}`;
export const combos = metrics.flatMap((m) => UNITS_.map((u) => ({ m: m.id, u: u.id })));
export const comboParam = (m: MetricId, u: UnitId) => suffix(m, u).replace(/\/$/, '') || undefined;
export const parseCombo = (s?: string): { m: MetricId; u: UnitId } => {
  const parts = (s ?? '').split('/').filter(Boolean);
  const u = (parts.find((p) => p.startsWith('in-'))?.slice(3) ?? 'hot-dogs') as UnitId;
  const m = (parts.find((p) => !p.startsWith('in-')) ?? 'revenue') as MetricId;
  return { m, u };
};
/** card file id: openai, openai.profit, openai.profit.combos, index.days */
export const cardId = (base: string, m: MetricId, u: UnitId) => [base, m === 'revenue' ? '' : m, u === 'hot-dogs' ? '' : u].filter(Boolean).join('.');

const MINUS = '−';
/** a count in the chosen unit: 136, 0.65, −37 in hot dogs; 33.3B or 49.6K for the small units */
export function count(v: number, u: Unit): string {
  const n = v / u.per;
  const s = u.id === 'hot-dogs' ? num(Math.abs(n)) : compact(Math.abs(n));
  return n < 0 ? MINUS + s : s;
}
/** rows for a list: companies with a figure, sorted high to low, and how many have none */
export function ranked(m: Metric) {
  const rows = companies
    .map((c) => ({ c, d: m.get(c) }))
    .filter((r): r is { c: Company; d: NonNullable<ReturnType<Metric['get']>> } => r.d != null)
    .sort((a, b) => b.d.v - a.d.v);
  return { rows, missing: companies.length - rows.length };
}

// ---- filters: where a company is from, and how far along its funding is ----
const EUROPE = new Set(['FR', 'GB', 'UK', 'DE', 'SE', 'NL', 'CH', 'NO', 'FI', 'ES', 'IT']);
export type RegionId = 'all' | 'us' | 'europe' | 'us-vs-europe' | 'china';
export type StageId = 'all' | 'seed-to-series-c' | 'series-d-and-later' | 'public' | 'bought-or-sold';
export const REGIONS: { id: RegionId; label: string }[] = [
  { id: 'all', label: 'Everywhere' },
  { id: 'us', label: 'US' },
  { id: 'europe', label: 'Europe' },
  { id: 'us-vs-europe', label: 'US vs Europe' },
  { id: 'china', label: 'China' },
];
export const region = (c: Company) => (c.country === 'US' ? 'us' : EUROPE.has(c.country) ? 'europe' : c.country === 'CN' ? 'china' : 'other');
export const STAGES: { id: StageId; label: string }[] = [
  { id: 'all', label: 'Any stage' },
  { id: 'seed-to-series-c', label: 'Seed to Series C' },
  { id: 'series-d-and-later', label: 'Series D and later' },
  { id: 'public', label: 'Public' },
  { id: 'bought-or-sold', label: 'Bought or sold' },
];
export function stage(c: Company): Exclude<StageId, 'all'> {
  const s = (c as Company & { stage?: string | null }).stage ?? '';
  if (/^IPO/i.test(s)) return 'public';
  if (/acqui|combination|chapter 11/i.test(s)) return 'bought-or-sold';
  if (/seed|series [abc]\b|first external|bootstrapped/i.test(s)) return 'seed-to-series-c';
  return 'series-d-and-later';
}
/** the names most people know; they get the bar chart */
export const FAMOUS = ['openai', 'anthropic', 'xai', 'mistral', 'deepseek', 'perplexity', 'cursor', 'midjourney', 'hugging-face', 'cohere', 'elevenlabs', 'scale-ai'];

/** whether a company is in a region/stage view */
export const inView = (c: Company, r: RegionId, st: StageId) =>
  (r === 'all' || region(c) === r || (r === 'us-vs-europe' && (region(c) === 'us' || region(c) === 'europe'))) && (st === 'all' || stage(c) === st);

// ---- home views: measure x unit x region x stage, each its own page. Paths: /, /profit/, /in-combos/, /us-vs-europe/,
// /valuation/in-days/china/public/ ... (defaults are left out). A view exists when at least one company has a figure in it.
export type View = { m: MetricId; u: UnitId; r: RegionId; s: StageId };
export const homePath = (v: View) => `/${suffix(v.m, v.u)}${v.r === 'all' ? '' : `${v.r}/`}${v.s === 'all' ? '' : `${v.s}/`}`;
export const viewRows = (v: View) => ranked(metric(v.m)).rows.filter((x) => inView(x.c, v.r, v.s));
export const views: View[] = combos.flatMap(({ m, u }) =>
  REGIONS.flatMap((r) => STAGES.map((st) => ({ m, u, r: r.id, s: st.id }))).filter((v) => viewRows(v).length > 0),
);
const viewSet = new Set(views.map(homePath));
export const viewExists = (v: View) => viewSet.has(homePath(v));
export function parseView(path?: string): View {
  const parts = (path ?? '').split('/').filter(Boolean);
  const pick = <T extends string>(ids: readonly { id: T }[], d: T) => (ids.find((x) => parts.includes(x.id))?.id ?? d) as T;
  const u = (parts.find((p) => p.startsWith('in-'))?.slice(3) ?? 'hot-dogs') as UnitId;
  const m = (METRICS.find((x) => parts.includes(x.id))?.id ?? 'revenue') as MetricId;
  return { m, u, r: pick(REGIONS, 'all'), s: pick(STAGES, 'all') };
}
/** card id for a home view: index, index.profit, index.combos.us-vs-europe.public */
export const viewCard = (v: View) => [cardId('index', v.m, v.u), v.r === 'all' ? '' : v.r, v.s === 'all' ? '' : v.s].filter(Boolean).join('.');
export const viewLabel = (v: View) => [v.r === 'all' ? '' : REGIONS.find((x) => x.id === v.r)!.label, v.s === 'all' ? '' : STAGES.find((x) => x.id === v.s)!.label].filter(Boolean).join(' · ');
