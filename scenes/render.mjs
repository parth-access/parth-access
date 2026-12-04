// Renders a scene page to an animated WebP.
//   node render.mjs city  ../assets/city.webp   -> fetches your contributions first (needs GITHUB_TOKEN + GH_LOGIN)
//   node render.mjs intro ../assets/intro.webp
// Options via env: FPS (default 20), WIDTH (output width, default 1000), QUALITY (webp, default 55)
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const [scene = 'city', out = path.join(here, '..', 'assets', `${scene}.webp`)] = process.argv.slice(2);
const FPS = +(process.env.FPS || 20), WIDTH = +(process.env.WIDTH || 1000), QUALITY = +(process.env.QUALITY || 55);

async function fetchContributions() {
  const token = process.env.GITHUB_TOKEN, login = process.env.GH_LOGIN;
  if (!token || !login) throw new Error('GITHUB_TOKEN and GH_LOGIN are needed to build the city');
  const query = `query($login:String!){ user(login:$login){ contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } } } }`;
  const res = await fetch('https://api.github.com/graphql', { method: 'POST', headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'commit-city' }, body: JSON.stringify({ query, variables: { login } }) });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error('GitHub API: ' + JSON.stringify(json.errors || json));
  const cal = json.data.user.contributionsCollection.contributionCalendar;
  await fs.writeFile(path.join(here, 'data.json'), JSON.stringify({ login, totalContributions: cal.totalContributions, weeks: cal.weeks }));
  console.log(`fetched ${cal.totalContributions} contributions for ${login}`);
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf' };
function serve() {
  const srv = http.createServer(async (req, res) => {
    const p = path.join(here, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(here)) { res.writeHead(403).end(); return; }
    try { const body = await fs.readFile(p); res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }).end(body); }
    catch { res.writeHead(404).end(); }
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

if (scene === 'city' && !process.env.SKIP_FETCH) await fetchContributions();
const srv = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 540 } });
page.on('pageerror', e => console.error('page error:', e.message));
await page.goto(`http://127.0.0.1:${srv.address().port}/${scene}.html`);
await page.waitForFunction('window.ready === true', null, { timeout: 120000 });
const dur = await page.evaluate('DUR'), n = Math.round(dur * FPS);
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'frames-'));
for (let i = 0; i < n; i++) {
  await page.evaluate(t => window.renderAt(t), i / FPS);
  await page.screenshot({ path: path.join(dir, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
}
await browser.close(); srv.close();
await fs.mkdir(path.dirname(out), { recursive: true });
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', path.join(dir, '%04d.jpg'), '-vf', `scale=${WIDTH}:-1:flags=lanczos`,
  '-c:v', 'libwebp_anim', '-loop', '0', '-q:v', String(QUALITY), '-compression_level', '6', out], { stdio: 'inherit' });
await fs.rm(dir, { recursive: true, force: true });
console.log(`wrote ${out} (${n} frames)`);
