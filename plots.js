import { fmt, unit } from './record.js';
import { pad, timeAt } from './protocol.js';
export const colors = [
  '#694482',
  '#287774',
  '#e55b35',
  '#b38921',
  '#3e5990',
  '#9d394a',
  '#728338',
  '#767171',
];
const num = (x) => Number(x.toFixed(2));
const lines = (k, n) => Array.from({ length: n }, (_, i) => k(i)).join('');
const asPP = (v) => (v > 0 ? '+' : '') + num(v / 100);
const line = (x1, y1, x2, y2, stroke = '#e7e2da', extra = '') =>
  `<path d="M${num(x1)} ${num(y1)} L${num(x2)} ${num(y2)}" stroke="${stroke}" fill="none" ${extra}/>`;
const txt = (x, y, value, anchor = 'middle', style = '') =>
  `<text x="${num(x)}" y="${num(y)}" text-anchor="${anchor}" ${style}>${value}</text>`;
function axis(lo, hi) {
  const target = Math.max(50, (hi - lo) / 5),
    step = [50, 100, 200, 250, 500, 1000, 2000, 2500, 4000, 5000].find((s) => s >= target) ?? 5000;
  const left = Math.floor((lo - step * 0.18) / step) * step,
    right = Math.ceil((hi + step * 0.18) / step) * step;
  return {
    left,
    right,
    ticks: Array.from({ length: 1 + Math.round((right - left) / step) }, (_, i) => left + i * step),
  };
}
export function scatter(result, c, idx) {
  const { pairs, lift, idle } = result.primary;
  const ax = axis(Math.min(0, ...pairs.map((x) => x.lift)), Math.max(c.gain, ...pairs.map((x) => x.lift)));
  const ay = axis(Math.min(0, ...pairs.map((x) => x.idle)), Math.max(c.idle, ...pairs.map((x) => x.idle)));
  const x = (v) => 54 + (516 * (v - ax.left)) / (ax.right - ax.left),
    y = (v) => 281 - (239 * (v - ay.left)) / (ay.right - ay.left);
  const pt = pairs[idx];
  return `<svg class="plot" viewBox="0 0 592 330" role="group" aria-label="每个点是一对时段。横向为十分钟接单增益，向上为空等增加。点击查看。">
 <rect x="${x(c.gain)}" y="${y(c.idle)}" width="${570 - x(c.gain)}" height="${281 - y(c.idle)}" fill="#e2efe7" rx="3"/>
 ${ax.ticks.map((v) => line(x(v), 43, x(v), 281, v === 0 ? '#b4ada6' : '#e5e0d8') + txt(x(v), 299, asPP(v))).join('')}
 ${ay.ticks.map((v) => line(54, y(v), 570, y(v), v === 0 ? '#b4ada6' : '#e5e0d8') + txt(43, y(v) + 4, asPP(v), 'end')).join('')}
 ${line(x(c.gain), 41, x(c.gain), 281, '#488575', 'stroke-dasharray="4 4" stroke-width="1.5"')}
 ${line(54, y(c.idle), 570, y(c.idle), '#488575', 'stroke-dasharray="4 4" stroke-width="1.5"')}
 ${txt(6, 18, '空等增幅 ↑  /  pp', 'start', 'class="axis"')}${txt(585, 323, '接单增益 →  /  pp', 'end', 'class="axis"')}
 ${pairs.map((p, i) => `<g tabindex="0" role="button" class="dot" data-do="point" data-val="${i}" aria-label="${p.market} 第 ${p.pair} 对，接单 ${fmt(p.lift)}，空等 ${fmt(p.idle)}" transform="translate(${x(p.lift)} ${y(p.idle)})"><title>${p.market} / ${pad(p.pair)}　接单 ${fmt(p.lift)} · 空等 ${fmt(p.idle)}</title><circle r="12" fill="transparent"/><circle r="7.8" stroke="#fffdf9" stroke-width="1.7" fill="${colors[Number(p.market.slice(1)) - 1]}" opacity=".94"/></g>`).join('')}
 <g pointer-events="none"><circle cx="${x(pt.lift)}" cy="${y(pt.idle)}" r="12" stroke="#382735" stroke-width="1.6" fill="none"/>
 <g transform="translate(${x(lift)} ${y(idle)})"><path d="M-10 0H10M0 -10V10" fill="none" stroke="#fff" stroke-width="6"/><path d="M-10 0H10M0 -10V10" fill="none" stroke="#291e29" stroke-width="3"/></g></g>
 </svg>`;
}
export function histogram({ hist, effect, space }) {
  const { bins, width } = hist;
  const peak = Math.max(...bins.map((x) => x.count)),
    left = 24,
    W = 560;
  const size = W / bins.length;
  const map = (v) => left + W / 2 + (size * v) / width;
  const edge = Math.abs(effect);
  const at = map(effect);
  return `<svg class="plot" viewBox="0 0 610 260" role="img" aria-label="全部 ${unit(space)} 种排期下的等权差值分布，实际 ${fmt(effect)}">
 ${[0, 0.5, 1].map((r) => line(left, 210 - r * 150, left + W, 210 - r * 150)).join('')}
 ${bins
   .map(({ center, count }) => {
     const h = count ? Math.max(2, (150 * count) / peak) : 0;
     return `<rect x="${map(center) - size * 0.43}" y="${210 - h}" width="${size * 0.86}" height="${h}" fill="${Math.abs(center) >= edge ? '#e55b35' : '#704d7d'}" rx="2"><title>组中值 ${fmt(center)} · ${unit(count)} 种</title></rect>`;
   })
   .join('')}
 ${line(at, 32, at, 211, '#c44420', 'stroke-width="2"')}${line(map(-effect), 47, map(-effect), 211, '#c44420', 'stroke-width="1.6" stroke-dasharray="4 3"')}
 ${txt(Math.min(540, Math.max(70, at)), 22, '观测 ' + fmt(effect), 'middle', 'class="highlight"')}
 ${[-16, -8, 0, 8, 16].map((k) => txt(map(k * width), 232, asPP(k * width))).join('')}
 ${txt(590, 254, '等权差值 / pp', 'end')}
 </svg>`;
}
export function curvePlot(curve) {
  return `<div class="powerPlot">${curve.points.map((r) => `<div><b>${fmt(r.effect, 1)}</b><span class="track"><i style="width:${100 * r.rate}%"></i><i style="width:${100 * r.both}%"></i></span><strong>${(100 * r.rate).toFixed(1)}%</strong><span>${(100 * r.both).toFixed(1)}%</span></div>`).join('')}</div>`;
}
export function orderMap(plan, active) {
  const c = plan.design;
  return `<div class="hscroll"><div class="program" style="--pairs:${c.pairs};min-width:${72 + Math.max(280, c.pairs * 100)}px">
 <div class="progTop">片区</div>${lines((j) => `<div class="progTop" title="${timeAt(c, 2 * c.segments * j)}">${timeAt(c, 2 * c.segments * j).slice(11)} 开始</div>`, c.pairs)}
 ${lines(
   (i) =>
     `<strong>M${pad(i + 1)}</strong>${lines((j) => {
       const g = i * c.pairs + j,
         first = plan.order[g] === '0' ? 'A' : 'B',
         second = first === 'A' ? 'B' : 'A';
       return `<button class="pairCell ${active === g ? 'highlighted' : ''}" aria-pressed="${active === g}" data-do="window" data-val="${g}" aria-label="M${pad(i + 1)} 第 ${j + 1} 对 ${first}${second}"><span class="${first}">${first}</span><span class="${second}">${second}</span></button>`;
     }, c.pairs)}`,
   c.markets,
 )}
 </div></div>`;
}
