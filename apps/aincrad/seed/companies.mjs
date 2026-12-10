// Company prep pages. The loop text comes from docs/meta-2026.md (the "### <name>" section), so the research doc stays the
// single source. Drill plans point at skills and problem ids in the bank.

export const skills = [
  { id: 'dsa', name: 'DSA patterns and complexity', blurb: 'Recognize the pattern, pick the structure, state time and space.' },
  { id: 'coding-cold', name: 'Coding out loud without AI', blurb: 'Clean, tested code under a timer while narrating.' },
  { id: 'ai-coding', name: 'AI-assisted coding and verification', blurb: 'Drive an assistant, test its output, reject wrong code.' },
  { id: 'comprehension', name: 'Reading and debugging unfamiliar code', blurb: 'Find, explain and fix the bug or the slow path.' },
  { id: 'sd-backend', name: 'Backend system design', blurb: 'Data model, scale math, consistency, failure modes.' },
  { id: 'sd-frontend', name: 'Frontend and product system design', blurb: 'Client architecture, rendering, sync, UX tradeoffs.' },
  { id: 'behavioral', name: 'Behavioral and senior signal', blurb: 'Scope, ambiguity, influence and impact in STAR stories.' },
]

export const companies = [
  {
    id: 'meta', name: 'Meta', doc: 'Meta (E5/E6)', careers: 'https://www.metacareers.com/',
    drills: [
      { skill: 'ai-coding', why: 'One onsite coding round is AI-assisted: fix failing tests, then extend a small codebase.', problems: ['meta-segments-total', 'meta-normalize-path'] },
      { skill: 'coding-cold', why: 'Phone screen is two mediums in about 40 minutes, no AI.', problems: ['meta-merge-into', 'meta-balance-parens', 'meta-mod-pow', 'meta-stain-box'] },
      { skill: 'sd-backend', why: 'Product or infra design round.', problems: ['sd-news-feed', 'sd-chat-fanout'] },
      { skill: 'behavioral', why: 'Scope and ambiguity decide E5 vs E6.', problems: ['bh-ambiguity', 'bh-ai-usage', 'bh-raise-bar'] },
    ],
  },
  {
    id: 'google', name: 'Google', doc: 'Google (L5)', careers: 'https://www.google.com/about/careers/applications/',
    drills: [
      { skill: 'dsa', why: 'About four coding rounds; graphs, DP and binary search on the answer dominate 2026 reports.', problems: ['google-islands', 'google-fair-shares', 'google-dungeon', 'google-smaller-right', 'google-even-split'] },
      { skill: 'comprehension', why: 'Code comprehension pilot: read, debug and optimize existing code.', problems: ['dbg-window-edge', 'dbg-dedupe-perf'] },
      { skill: 'coding-cold', why: 'At least one round is in person, on a whiteboard or laptop without AI.', problems: ['google-longest-run', 'google-lru', 'google-rolling-mean'] },
      { skill: 'behavioral', why: 'Googliness and leadership round.', problems: ['bh-conflict-peer', 'bh-mentor'] },
    ],
  },
  {
    id: 'anduril', name: 'Anduril', doc: 'Anduril (software engineer, senior)', careers: 'https://www.anduril.com/careers/',
    drills: [
      { skill: 'behavioral', why: '"Why Anduril?" carries real weight from the first call.', problems: ['bh-why-mission', 'bh-mission-hard', 'bh-hard-project'] },
      { skill: 'dsa', why: '60-minute HackerRank round, graphs and heaps, vague prompt on purpose.', problems: ['anduril-build-order', 'anduril-clear-path', 'anduril-spread', 'anduril-field-of-view', 'anduril-longest-loop', 'google-islands'] },
      { skill: 'coding-cold', why: 'Practical API and data problems; clarify requirements out loud.', problems: ['anduril-brace-expand', 'reddit-rate-limiter'] },
      { skill: 'sd-backend', why: 'System design or OOD round.', problems: ['sd-sensor-fusion', 'fd-maps-ui'] },
    ],
  },
  {
    id: 'palantir', name: 'Palantir', doc: 'Palantir', careers: 'https://www.palantir.com/careers/',
    drills: [
      { skill: 'comprehension', why: 'Re-engineering round: a large codebase with a subtle bug.', problems: ['dbg-dedupe-perf', 'dbg-emitter-skip', 'dbg-split-cents'] },
      { skill: 'sd-backend', why: 'Decomposition round: break a vague product problem into parts.', problems: ['sd-sensor-fusion', 'sd-feature-flags'] },
      { skill: 'behavioral', why: 'Mission and ownership.', problems: ['bh-failure', 'bh-ambiguity'] },
    ],
  },
  {
    id: 'linear', name: 'Linear', doc: 'Linear', careers: 'https://linear.app/careers',
    drills: [
      { skill: 'sd-frontend', why: 'Product craft and a paid work trial: ship a polished feature end to end.', problems: ['fd-collab-editor'] },
      { skill: 'behavioral', why: 'Taste and judgment about tradeoffs.', problems: ['bh-tradeoff', 'bh-raise-bar'] },
    ],
  },
  {
    id: 'discord', name: 'Discord', doc: 'Discord', careers: 'https://discord.com/careers',
    drills: [
      { skill: 'sd-backend', why: 'Messaging, fan-out and presence.', problems: ['sd-chat-fanout', 'sd-rate-limiter'] },
      { skill: 'dsa', why: 'Trie word search reported.', problems: ['discord-word-hunt', 'reddit-word-ladder'] },
      { skill: 'behavioral', why: '"A time you disagreed" is reported.', problems: ['bh-disagree'] },
    ],
  },
  {
    id: 'affirm', name: 'Affirm', doc: 'Affirm', careers: 'https://www.affirm.com/careers',
    drills: [
      { skill: 'coding-cold', why: 'Practical coding: nested data, carts, JSON records.', problems: ['affirm-flatten-record', 'affirm-cart', 'affirm-hit-counter'] },
      { skill: 'comprehension', why: 'Money bugs are the classic trap.', problems: ['dbg-split-cents'] },
      { skill: 'sd-frontend', why: 'One-hour design round.', problems: ['fd-checkout', 'sd-ledger'] },
    ],
  },
  {
    id: 'coinbase', name: 'Coinbase', doc: 'Coinbase', careers: 'https://www.coinbase.com/careers',
    drills: [
      { skill: 'coding-cold', why: '90-minute multi-level CodeSignal practical problem.', problems: ['coinbase-ledger', 'coinbase-versioned-kv'] },
      { skill: 'ai-coding', why: 'A 2026 senior report lists an AI coding interview.', problems: ['coinbase-ledger'] },
      { skill: 'sd-backend', why: 'Transactions and ledgers.', problems: ['sd-ledger'] },
    ],
  },
  {
    id: 'posthog', name: 'PostHog', doc: 'PostHog', careers: 'https://posthog.com/careers',
    drills: [
      { skill: 'coding-cold', why: 'Paid SuperDay: build a feature in an unfamiliar codebase in a day.', problems: ['dbg-emitter-skip'] },
      { skill: 'sd-backend', why: 'Product infrastructure (flags, events).', problems: ['sd-feature-flags'] },
    ],
  },
  {
    id: 'reddit', name: 'Reddit', doc: 'Reddit', careers: 'https://www.redditinc.com/careers',
    drills: [
      { skill: 'coding-cold', why: 'Tree building and rate limiting reported (2026-02).', problems: ['reddit-thread-tree', 'reddit-rate-limiter', 'reddit-word-ladder'] },
      { skill: 'sd-backend', why: 'Rate limiting and counters at scale.', problems: ['sd-rate-limiter'] },
      { skill: 'behavioral', why: '"A challenging project" reported.', problems: ['bh-hard-project'] },
    ],
  },
  {
    id: 'shield-ai', name: 'Shield AI', doc: 'Shield AI', careers: 'https://shield.ai/careers/',
    drills: [
      { skill: 'dsa', why: 'Hash map from scratch reported.', problems: ['shield-hash-table', 'google-lru'] },
      { skill: 'behavioral', why: 'Mission alignment.', problems: ['bh-mission-hard', 'bh-why-mission'] },
    ],
  },
  {
    id: 'nominal', name: 'Nominal', doc: 'Nominal', careers: 'https://nominal.io/careers',
    drills: [
      { skill: 'sd-frontend', why: 'Front-end take-home; data-heavy UIs.', problems: ['fd-ops-dashboard'] },
      { skill: 'behavioral', why: 'Startup ownership.', problems: ['bh-ambiguity'] },
    ],
  },
  {
    id: 'linkedin', name: 'LinkedIn (reference)', doc: 'Canva and LinkedIn (reference loops for AI rounds)', careers: 'https://careers.linkedin.com/',
    drills: [
      { skill: 'ai-coding', why: 'AI-enabled CoderPad round: familiar patterns, AI cannot edit the code.', problems: ['linkedin-merge-ranges', 'google-lru', 'linkedin-max-stack', 'linkedin-weight-sum'] },
    ],
  },
]

// Levels.fyi, United States, Software Engineer, read 2026-12-07 (see docs/meta-2026.md section 3).
const LV = (slug) => `https://www.levels.fyi/companies/${slug}/salaries/software-engineer`
export const comp = [
  { company: 'meta', level: 'E5', total: 439000, base: 227000, stock: 189000, bonus: 23900, source: LV('facebook'), as_of: '2026-12-06' },
  { company: 'meta', level: 'E6', total: 673000, source: LV('facebook'), as_of: '2026-12-06' },
  { company: 'google', level: 'L5', total: 421000, base: 227000, stock: 163000, bonus: 30400, source: LV('google'), as_of: '2026-12-06' },
  { company: 'google', level: 'L6', total: 532000, source: LV('google'), as_of: '2026-12-06' },
  { company: 'reddit', level: 'IC4 Senior', total: 435000, base: 251000, stock: 184000, source: LV('reddit'), as_of: '2026-10-06' },
  { company: 'affirm', level: 'L6 Senior', total: 361000, source: LV('affirm'), as_of: '2026-11-26' },
  { company: 'affirm', level: 'L7 Staff', total: 394000, source: LV('affirm'), as_of: '2026-11-26' },
  { company: 'coinbase', level: 'IC5 Senior', total: 401000, base: 206000, stock: 180000, bonus: 14600, source: LV('coinbase'), as_of: '2026-11-24' },
  { company: 'discord', level: 'L3 Senior', total: 364000, base: 260000, stock: 103000, source: LV('discord'), as_of: '2026-11-09' },
  { company: 'discord', level: 'L4', total: 446000, source: LV('discord'), as_of: '2026-11-09' },
  { company: 'anduril', level: 'IC4 Senior', total: 325000, base: 202000, stock: 121000, source: LV('anduril-industries'), as_of: '2026-11-25' },
  { company: 'anduril', level: 'IC5 Lead', total: 372000, source: LV('anduril-industries'), as_of: '2026-11-25' },
  { company: 'posthog', level: 'median (no level split)', total: 252000, source: LV('posthog'), as_of: '2026-12-07' },
  { company: 'palantir', level: 'median (range $211k to $285k)', total: 232500, source: LV('palantir'), as_of: '2026-11-27' },
  { company: 'nominal', level: 'median (no level split)', total: 200000, source: LV('nominal'), as_of: '2026-12-07' },
  { company: 'shield-ai', level: 'Senior', total: 202000, source: LV('shield-ai'), as_of: '2026-12-05' },
  { company: 'shield-ai', level: 'Staff (top of range)', total: 272000, source: LV('shield-ai'), as_of: '2026-12-05' },
]
