// Copies the Christmas game's built files into public/marcin-xmas/, replacing what was there: node scripts/xmas-files.mjs <dist folder>
// The folder needs index.html and gift/index.html. Links to its js and css get ?v=<content hash>, because _headers lets browsers keep those for a year.
// Nothing is changed when something is wrong. check-links.mjs runs the same checks on what is in public/.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const TYPES = /\.(html|js|css|json|woff2|ttf|glb|png|jpg|webp|svg|mp3|m4a|txt)$/;
const SITE_FILES = /^\/(base\.css|page\.css|favicon\.svg)$/;   // what a hand-kept page here may take from the site itself
const MAX = 25 * 1024 * 1024;   // Cloudflare's limit for one file
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const LINK = /(<(?:script|link|img|source|audio|video)\b[^>]*?\s(?:src|href)=")([^"]*)(")/g;

// The file in `dir` that a link in the page `from` points at; undefined when it leaves /marcin-xmas/.
function target(dir, from, link) {
  const u = new URL(link, `https://halmic.com/marcin-xmas/${path.relative(dir, from).split(path.sep).join('/')}`);
  if (u.origin !== 'https://halmic.com' || !u.pathname.startsWith('/marcin-xmas/')) return undefined;
  return path.join(dir, decodeURIComponent(u.pathname.slice('/marcin-xmas/'.length)));
}

// What is wrong with a copy of the game, as a list of lines. `site`: the public/ folder it is in, once it is.
export function problems(dir, site) {
  const bad = [], files = walk(dir), linked = new Set();
  const say = (f, what) => bad.push(`marcin-xmas/${path.relative(dir, f)}: ${what}`);
  for (const f of files) {
    if (!TYPES.test(f) && path.basename(f) !== 'LICENSE') say(f, 'a kind of file that is not expected here');
    if (path.relative(dir, f).split(path.sep).some((p) => p.startsWith('.'))) say(f, 'hidden file');
    if (!fs.lstatSync(f).isFile()) say(f, 'not a plain file');
    else if (fs.statSync(f).size > MAX) say(f, 'over 25 MB');
  }
  if (!fs.existsSync(path.join(dir, 'index.html'))) bad.push('marcin-xmas/index.html is missing');
  for (const f of files.filter((x) => x.endsWith('.html'))) {
    const h = fs.readFileSync(f, 'utf8');
    if (!/<meta name="robots" content="noindex/.test(h)) say(f, 'no noindex');
    if (/<style\b|\sstyle="|\son[a-z]+="/.test(h)) say(f, 'inline style or handler (CSP)');
    for (const m of h.matchAll(/<script\b([^>]*)>/g)) if (!/\ssrc="/.test(m[1])) say(f, 'inline script (CSP)');
    for (const [, , link] of h.matchAll(LINK)) {
      if (link.startsWith('data:')) continue;
      const t = target(dir, f, link);
      if (!t) { if (!(site && SITE_FILES.test(link) && fs.existsSync(path.join(site, link)))) say(f, `${link} is outside /marcin-xmas/`); continue; }
      if (!fs.existsSync(t)) { say(f, `${link} does not exist`); continue; }
      if (/\.(js|css)$/.test(t)) { linked.add(t); if (!link.endsWith(`?v=${hash(t)}`)) say(f, `${link} needs ?v=${hash(t)}`); }
    }
  }
  for (const f of files.filter((x) => x.endsWith('.css'))) {
    for (const [, link] of fs.readFileSync(f, 'utf8').matchAll(/url\(\s*["']?([^"')]+)/g)) {
      const t = /^(data:|#)/.test(link) ? f : target(dir, f, link);
      if (!t || !fs.existsSync(t)) say(f, `${link} ${t ? 'does not exist' : 'is outside /marcin-xmas/'}`);
    }
  }
  for (const f of files) if (/\.(js|css)$/.test(f) && !linked.has(f)) say(f, 'no page links to it, so browsers would keep an old copy for a year');
  return bad;
}
const hash = (f) => crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex').slice(0, 8);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const from = process.argv[2] && path.resolve(process.argv[2]), pub = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
  const stop = (lines) => { console.error(lines.join('\n')); process.exit(1); };
  if (!from || !fs.existsSync(path.join(from, 'index.html')) || !fs.existsSync(path.join(from, 'gift/index.html'))) stop(['usage: node scripts/xmas-files.mjs <folder with index.html and gift/index.html>']);
  const to = path.join(pub, 'marcin-xmas'), fresh = path.join(pub, '..', '.xmas-new');
  const clean = () => fs.rmSync(fresh, { recursive: true, force: true });
  clean();
  try {
    fs.cpSync(from, fresh, { recursive: true, filter: (f) => path.basename(f) !== '.DS_Store' });
    for (const f of walk(fresh).filter((x) => x.endsWith('.html'))) {
      fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(LINK, (all, a, link, z) => {
        const t = !link.startsWith('data:') && target(fresh, f, link);
        return t && /\.(js|css)$/.test(t) && fs.existsSync(t) ? `${a}${link.split('?')[0]}?v=${hash(t)}${z}` : all;
      }));
    }
    const bad = problems(fresh);
    if (bad.length) { clean(); stop([...bad, 'nothing was copied']); }
    fs.rmSync(to, { recursive: true, force: true });
    fs.renameSync(fresh, to);
  } finally { clean(); }
  const files = walk(to);
  console.log(`copied ${files.length} files, ${(files.reduce((n, f) => n + fs.statSync(f).size, 0) / 1e6).toFixed(1)} MB, into public/marcin-xmas/`);
}
