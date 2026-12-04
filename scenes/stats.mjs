// Builds stats.svg from data.json: big crisp numbers + a weekly activity strip. Fonts are embedded so it renders the same everywhere.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));

export async function buildStats(out) {
  const data = JSON.parse(await fs.readFile(path.join(here, 'data.json'), 'utf8'));
  const days = data.weeks.flatMap(w => w.contributionDays);
  const total = data.totalContributions ?? days.reduce((a, d) => a + d.contributionCount, 0);
  let best = days[0], longest = 0, run = 0;
  for (const d of days) { if (d.contributionCount > best.contributionCount) best = d; run = d.contributionCount ? run + 1 : 0; longest = Math.max(longest, run); }
  let cur = 0; for (let i = days.length - 1; i >= 0; i--) { if (days[i].contributionCount) cur++; else if (i === days.length - 1) continue; else break; }
  const weekly = data.weeks.map(w => w.contributionDays.reduce((a, d) => a + d.contributionCount, 0)), wmax = Math.max(1, ...weekly);
  const fmt = n => n.toLocaleString('en-US');
  const day = s => new Date(s + 'T00:00:00Z').toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const font = async f => (await fs.readFile(path.join(here, 'fonts', f))).toString('base64');
  const [archivo, dmsans] = await Promise.all([font('card-archivo.woff'), font('card-dmsans.woff')]);

  const W = 1760, H = 470, cols = [
    ['TOTAL', fmt(total), 'in the last year', '#C6FF3D'],
    ['BEST DAY', fmt(best.contributionCount), `on ${day(best.date)}`, '#FF3D8B'],
    ['LONGEST STREAK', `${longest}`, longest === 1 ? 'day in a row' : 'days in a row', '#3DF5FF'],
    ['CURRENT STREAK', `${cur}`, cur === 1 ? 'day and counting' : 'days and counting', '#FFB547'],
  ];
  const cw = (W - 120) / 4;
  const colSvg = cols.map(([k, v, sub, c], i) => { const x = 60 + i * cw + 36;
    return `<g>${i ? `<line x1="${60 + i * cw}" y1="70" x2="${60 + i * cw}" y2="250" stroke="#26232f" stroke-width="2"/>` : ''}
<text x="${x}" y="98" class="k" fill="${c}">${k}</text>
<text x="${x}" y="206" class="v">${v}</text>
<text x="${x}" y="252" class="s">${sub}</text></g>`; }).join('\n');
  const bw = (W - 192) / weekly.length;
  const bars = weekly.map((v, i) => { const h = v ? 8 + Math.pow(v / wmax, .7) * 62 : 4; const t = v / wmax;
    const c = t > .66 ? '#C6FF3D' : t > .33 ? '#FF3D8B' : v ? '#6b2bd9' : '#221d30';
    return `<rect x="${(96 + i * bw + 2).toFixed(1)}" y="${(434 - h).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${c}"/>`; }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${fmt(total)} contributions this year; best day ${best.contributionCount} on ${day(best.date)}; longest streak ${longest} days; current streak ${cur} days">
<style>
@font-face{font-family:A;src:url(data:font/woff;base64,${archivo}) format('woff')}
@font-face{font-family:D;src:url(data:font/woff;base64,${dmsans}) format('woff')}
.k{font:600 28px D,sans-serif;letter-spacing:4px}
.v{font:400 104px A,'Arial Black',sans-serif;fill:#F3F1EA}
.s{font:600 32px D,sans-serif;fill:#9a93b5}
</style>
<rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="36" fill="#0B0B10" stroke="#26232f" stroke-width="3"/>
${colSvg}
<text x="96" y="338" class="k" fill="#6f6790">WEEK BY WEEK</text>
${bars}
</svg>`;
  await fs.writeFile(out, svg);
  return { total, best, longest, cur };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(await buildStats(process.argv[2] || 'stats.svg'));
