# The Glizzy Index

AI company revenue, priced in Costco $1.50 hot dogs. Live at https://glizzy.halmic.com.

One 🌭 is what Costco takes in from hot dog combos in a year (units × $1.50). Every company's revenue is counted in those
hot dogs: one emoji per year of hot dog sales, the last one cut to the fraction. Black on white; the hot dog is the only colour.

## Stack

- [Astro](https://astro.build) static build. Every page is prerendered HTML, so it is fully indexable.
- [Base UI](https://base-ui.com) for the interactive bits (search autocomplete, buttons), styled with Tailwind CSS v4.
- Inter Tight (self-hosted) for type, native emoji on the page.
- [satori](https://github.com/vercel/satori) + resvg render the social cards after the build.
- Served as a static-assets Cloudflare Worker (`wrangler.jsonc`) on the `glizzy.halmic.com` custom domain.

## Layout

- `src/data/data.json`: the whole dataset (hot dog units and price, one row per company with sources and notes).
- `src/lib/glizzy.ts`: derived metrics and number formatting. `src/lib/copy.ts`: the one-line verdicts (meta and alt text). `src/components/Dogs.astro`: the hot dog count.
- The title is two menus, "AI revenue ▾ in Costco Hot Dogs' Revenue ▾". Every pair is its own pre-rendered page and card:
  measure (`revenue`, `profit`, `valuation`, `funding`) and unit (`hot-dogs` = a year of sales, `combos` = one $1.50
  combo, `days` = a day of sales). Paths: `/`, `/valuation/`, `/in-combos/`, `/profit/in-days/`, and the same after
  `/vs/<slug>/`. A measure only appears once at least five companies have a figure for it.
- `src/pages/[...combo].astro`: the index. `src/pages/vs/[slug]/[...combo].astro`: one company.
- `scripts/cards.ts`: writes `dist/og/<id>.png` (id: `openai`, `openai.valuation.combos`, `index.days`, ...) (1200×630 link previews), `dist/share/<id>.png` (1080×1350, what the
  Share button sends) and the favicons. Every image carries the `glizzy.halmic.com` watermark.

## Develop

```bash
npm install
npm run dev        # http://localhost:4321
npm run build      # astro build + cards into dist/
npm run preview    # wrangler dev on the built dist/
```

To add or update a company, edit `src/data/data.json` and rebuild. The slug becomes `/vs/<slug>/`.

## Deploy

`.github/workflows/deploy.yml` builds every push and PR, and deploys `main` when these are set on the repo:

- secret `CLOUDFLARE_API_TOKEN` (a token with Workers Scripts:Edit and Workers Routes/Custom Domains on the halmic.com zone)
- variable `CLOUDFLARE_ACCOUNT_ID`
- variable `DEPLOY_GLIZZY=true`

The first deploy creates the `halmic-glizzy` Worker and attaches `glizzy.halmic.com` (the halmic.com zone must be in the
same Cloudflare account). Manual alternative: `npx wrangler login && npm run build && npm run deploy`.

## Identity

The site sits under the halmic persona: no real names or portfolio domain in anything it ships (text, metadata, images).

## Credits

Emoji in generated images: [Noto Emoji](https://github.com/googlefonts/noto-emoji), Apache License 2.0. Figures come from
the sources linked on each page. Satire, not financial advice, not affiliated with Costco or any company listed.
