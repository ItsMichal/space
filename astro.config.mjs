import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { companies, combos, metric, suffix } from './src/lib/glizzy.ts';

// pages with no figure for that measure (e.g. a valuation nobody has published) stay out of the sitemap; they are noindex too
const empty = new Set(companies.flatMap((c) => combos.filter((k) => !metric(k.m).get(c)).map((k) => `https://glizzy.halmic.com/vs/${c.slug}/${suffix(k.m, k.u)}`)));

export default defineConfig({
  site: 'https://glizzy.halmic.com',
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'auto' },
  integrations: [react(), sitemap({ filter: (page) => !empty.has(page) })],
  vite: { plugins: [tailwindcss()] },
});
