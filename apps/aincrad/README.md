# Aincrad

A private interview trainer and job-search hub at https://aincrad.michal.ai. A floating castle of 100 floors: every
graded round you pass clears a floor, and every 10th floor is a gate that also needs a minimum average skill level.

Only the owner can get in. Cloudflare Access sits in front of the hostname, and the Worker checks the Access token
again on every request.

## Architecture

```
browser ── Cloudflare Access (one-time PIN, owner email only)
   │
   ▼
Worker "aincrad" (worker/index.ts), custom domain aincrad.michal.ai, workers.dev and preview URLs off
   ├─ verifyAccessJwt (worker/auth.js): Cf-Access-Jwt-Assertion header or CF_Authorization cookie, RS256 against
   │    https://<team>.cloudflareaccess.com/cdn-cgi/access/certs, aud = ACCESS_AUD, email = OWNER_EMAIL. Else 403.
   ├─ /api/*  JSON API over D1 (binding DB, database "aincrad")
   │    state, settings, skills/:id, problems[/:id], t/:table[/:id] (pipeline, contacts, interviews, stories, comp,
   │    companies), attempts[/:id[/finish|/events|/log]], ai (streams SSE), ai/estimate, ai/log, trends, export
   ├─ /api/ai: Anthropic Messages API (@anthropic-ai/sdk, streaming). Sonnet 5.5 by default, Opus 5.5 or Haiku 5.5
   │    per session. Every prompt and reply is stored in ai_calls. Graders return JSON that updates skills and spaced
   │    repetition (worker/progress.js). Chat modes use prompt caching: the stable system prompt is one cached block
   │    and automatic caching covers the growing conversation; cache reads and writes are stored and priced.
   ├─ /api/ai/estimate: the same request /api/ai would send, token-counted (free) and priced (worker/cost.js). The
   │    client shows it and waits for Send or Skip before every call; settings.ai_confirm_over (dollars) stops asking
   │    below that amount. Skips are logged on the attempt.
   ├─ /api/attempts/:id/log: one JSON document per round (attempt, totals, and a timeline merging attempt_events with
   │    ai_calls). #/log/:id shows it, downloads it, and runs the analyze mode (Haiku 5.5) over it. The newest
   │    analysis's "Fix next" lines (two weeks at most) lead the Next list on the Castle page.
   ├─ /api/trends: rounds, results, minutes and AI spend per week for 12 weeks, shown on #/history. #/settings sets
   │    the default model and the ask-before-calling threshold.
   └─ everything else: the React SPA from ./dist (ASSETS binding, run_worker_first so assets are behind the check too)
```

- **Client** (`src/`): Vite, React 19, hash routing. Monaco loads from jsDelivr, with a plain textarea as the fallback.
- **Code runs only in the browser.**
  - JavaScript and TypeScript run in a module Web Worker (`src/runner/js.worker.ts`). TypeScript is transpiled there
    with `typescript.js`.
  - Python runs through Pyodide in its own worker (`src/runner/py.worker.ts`).
  - The page kills a worker after 5 seconds, or 10 seconds for the multi-file debugging codebases.
  - Nothing is executed on the server.
- **Data**: D1. The migrations in `migrations/` are bundled into the Worker as text. The Worker applies any that have
  not run yet on its first request (`worker/sql.js`), so a deploy needs no separate migrate step. `GET /api/export`
  (the History page button) downloads every table as JSON.
- **Research**: `docs/meta-2026.md` covers interview formats at the target companies as of late 2026, with dated
  sources and unverified claims marked.

### Training modes

| Mode | Page | Graded on |
| --- | --- | --- |
| Socratic tutor | `#/tutor` | not graded; feeds spaced repetition only |
| Classic coding (no AI, hidden tests, narration) | `#/classic/:id` | approach, correctness, complexity, communication |
| AI-assisted (60 min, assistant panel, full log) | `#/ai/:id` | problem solving, code quality, verification, communication. The assistant sometimes plants a subtle bug; accepting it costs you |
| Code comprehension and debugging | `#/debug/:id` | root cause, fix, explanation |
| System design (canvas, requirement changes at turns 3 and 6) | `#/design/:id` | requirements, design, deep dive, tradeoffs, adaptability |
| Behavioral (STAR story bank) | `#/behavioral` | scope, ambiguity, influence, impact |

A skill level goes up only after 2 or more independent passes, at least one of them cold recall (a problem you have
not touched in 3 days). Independent means no hints and not in tutor mode. A failed review drops the level.

## Setting the secrets

The Worker needs four secrets. Set them from this folder; each command prompts for the value, so it never lands in
shell history or in the repo:

```bash
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put OWNER_EMAIL          # the one email allowed in
npx wrangler secret put ACCESS_TEAM_DOMAIN   # "<team>" or "<team>.cloudflareaccess.com"
npx wrangler secret put ACCESS_AUD           # the Access application's Application Audience (AUD) tag
```

Until the three Access values are set, the Worker answers 403 to everything (it fails closed). Until the API key is
set, the app works but every AI call returns 503 and the home page shows a banner.

### Cloudflare Access (dashboard, once)

The labels below are from the Zero Trust dashboard as of late 2026 and may move slightly.

1. Open https://one.dash.cloudflare.com and pick the account that has michal.ai.
2. If this is the first time, choose a team name and the **Free** plan (up to 50 users, $0).
3. Under **Integrations → Identity providers**, **One-time PIN** is there by default. Google is optional.
4. Under **Access controls → Applications**, choose **Add an application → Self-hosted**:
   - Name `Aincrad`. Public hostname: subdomain `aincrad`, domain `michal.ai`, path empty.
   - Add a policy: action **Allow**, include **Emails** with your email.
   - Login methods: One-time PIN (plus Google if you added it).
   - Save.
5. Open the new application and copy its **Application Audience (AUD) Tag** into `ACCESS_AUD`. The team domain is
   under **Settings → Team name and domain**.

## Adding problems

Write every prompt in your own words. Don't copy problem statements from LeetCode or other sites: store the title,
a link to the original and your own summary or variant, with your own tests.

- **From the app**: Problem bank, then **Add a problem**. The form includes a JSON template for the `data` field
  (variants and tests for coding problems; files and `tests.js` for debugging).
- **In the repo** (seed data shipped with every deploy):
  1. Add the problem to `seed/coding.mjs`, `seed/debug.mjs` or `seed/prompts.mjs`, or the company entry to
     `seed/companies.mjs`.
  2. For coding problems, add a reference solution to `test/reference.mjs`. `npm test` runs it against every visible
     and hidden case.
  3. Run `npm run seed`. This rewrites `migrations/0002_seed.sql`, which upserts by id, so your own edits to other
     rows survive.
  4. Schema changes go in a new `migrations/000N_*.sql`. Never edit one that has already shipped.

CI fails if `migrations/0002_seed.sql` is out of date with `seed/*.mjs`.

## Local development

```bash
cp .dev.vars.example .dev.vars   # DEV_BYPASS_ACCESS=1, honored only on localhost / 127.0.0.1
npm run dev -w @space/aincrad    # vite build, then wrangler dev on http://127.0.0.1:8790 with a local D1
```

Checks: `npm run typecheck`, `npm test` (SQL splitter, seed, Access JWT verification, progression rules, reference
solutions).

## Redeploying

Merge to `main`. `.github/workflows/deploy.yml` runs the `deploy-aincrad` job whenever `apps/aincrad/**` changes:
checks, `vite build`, `wrangler deploy`, then a smoke test. The smoke test requires every path, and a forged token, to
come back 302 (the Access login) or 403. It does not need a database id: wrangler created the `aincrad` D1 database
on the first deploy and binds it by name.

To redeploy without a change, use **Actions → Deploy → Run workflow → aincrad**.

Everything stays on the Cloudflare free tier: one Worker, one D1 database and Access Free. Anthropic API usage is
billed to your Anthropic account.
