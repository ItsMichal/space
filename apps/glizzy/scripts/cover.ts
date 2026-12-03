// One-off: the 960x504 cover the halmic.com home page uses for its Glizzy Index tile. Tiles crop it to anything from
// a square to a wide strip and lay a caption over the bottom, so it is one hot dog, centred and lifted, on white.
// Writes PNG to the path given: node scripts/cover.ts <out.png>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';

const require = createRequire(import.meta.url);
const out = process.argv[2];
if (!out) throw new Error('usage: node scripts/cover.ts <out.png>');

const noto = require('@iconify-json/noto/icons.json');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 504"><rect width="960" height="504" fill="#ffffff"/><g transform="translate(355 112) scale(1.95)">${noto.icons['hot-dog'].body}</g></svg>`;
fs.writeFileSync(out, new Resvg(svg).render().asPng());
console.log('wrote', out);
