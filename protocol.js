/**
 * A single coin chooses AB or BA inside each adjacent pair for one market.
 * Every window is treated symmetrically, even across a BB or AA boundary.
 */
export const defaults = Object.freeze({
  code: 'FS-210',
  start: '2026-11-07T08:00',
  markets: 4,
  pairs: 4,
  segments: 6,
  wash: 1,
  alpha: 50,
  gain: 200,
  idle: 150,
  floor: -200,
  spill: 500,
});
export const minutes = 10;
export const protocolVersion = 'flipstrata/plan-v1';
export const experimentName = '十分钟接单率';
export const pad = (n) => String(n).padStart(2, '0');
export const market = (n) => 'M' + pad(n + 1);
export const requireThat = (truth, message) => {
  if (!truth) throw Error(message);
};
export function schema(obj, keys, label) {
  requireThat(
    obj &&
      typeof obj === 'object' &&
      !Array.isArray(obj) &&
      keys.length === Object.keys(obj).length &&
      keys.every((k) => Object.hasOwn(obj, k)),
    label + '字段不匹配',
  );
}
export function integer(n, lo, hi, label) {
  requireThat(
    Number.isSafeInteger(n) && n >= lo && n <= hi,
    label + '应是 ' + lo + ' 到 ' + hi + ' 的整数',
  );
}
export function normalize(input) {
  schema(input, Object.keys(defaults), '方案');
  const { code, start, markets, pairs, segments, wash, alpha, gain, idle, floor, spill } = input;
  requireThat(
    typeof code === 'string' && /^[A-Z][A-Z0-9-]{2,19}$/.test(code),
    '实验编号需为 3–20 位大写字母、数字或短横线，首位为字母',
  );
  requireThat(
    typeof start === 'string' && /^20[0-9]{2}-\d{2}-\d{2}T\d{2}:[0-5]0$/.test(start),
    '起点使用 UTC+8 整十分钟',
  );
  const base = Date.parse(start + 'Z');
  requireThat(
    Number.isFinite(base) && new Date(base).toISOString().slice(0, 16) === start,
    '日期或时间无效',
  );
  integer(markets, 2, 8, '片区数');
  integer(pairs, 2, 8, '每区对数');
  requireThat(markets * pairs <= 32, '总计最多 32 对，请减少片区或时段对数');
  integer(segments, 3, 8, '每窗切片数');
  integer(wash, 0, segments - 2, '清洗切片数');
  requireThat([10, 50, 100].includes(alpha), '双侧显著性水平需为 1%、5% 或 10%');
  integer(gain, 1, 3000, '最低增益 bp');
  integer(idle, 0, 2000, '空等增加上限 bp');
  integer(floor, -3000, 0, '片区底线 bp');
  integer(spill, 0, 3000, '跨区上限 bp');
  return { code, start, markets, pairs, segments, wash, alpha, gain, idle, floor, spill };
}
// A UTC date is used as a wall-clock counter, preventing host timezone shifts.
export const timeAt = (c, i) =>
  new Date(Date.parse(c.start + 'Z') + i * minutes * 60000).toISOString().slice(0, 16);
export function budget(input) {
  const c = normalize(input),
    units = c.markets * c.pairs,
    windows = units * 2,
    space = 2 ** units;
  return {
    units,
    windows,
    space,
    minP: 2 / space,
    reachable: 2000 <= space * c.alpha,
    rows: windows * c.segments,
    discarded: windows * c.wash,
    usable: windows * (c.segments - c.wash),
    duration: c.pairs * 2 * c.segments * minutes,
    end: timeAt(c, c.pairs * 2 * c.segments),
  };
}
export function canonical(x) {
  if (Array.isArray(x)) return '[' + x.map(canonical).join(',') + ']';
  if (x && typeof x === 'object')
    return (
      '{' +
      Object.keys(x)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canonical(x[k]))
        .join(',') +
      '}'
    );
  requireThat(
    x === null || typeof x === 'string' || typeof x === 'boolean' || Number.isFinite(x),
    '无法封存非法值',
  );
  return JSON.stringify(x);
}
export async function fingerprint(value) {
  const bytes = new TextEncoder().encode(canonical(value));
  const buffer = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(buffer)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
function coins(length) {
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (x) => String(x & 1)).join('');
}
export async function register(input, order) {
  const c = normalize(input);
  const n = c.markets * c.pairs;
  const bits = order ?? coins(n);
  requireThat(
    typeof bits === 'string' && /^[01]+$/.test(bits) && bits.length === n,
    '每个时段对需要一个 AB / BA 顺序位',
  );
  const content = { format: protocolVersion, design: c, order: bits };
  return { ...content, digest: await fingerprint(content) };
}
export async function validatePlan(plan) {
  schema(plan, ['format', 'design', 'order', 'digest'], '登记文件');
  requireThat(plan.format === protocolVersion, '登记文件版本不兼容');
  requireThat(typeof plan.order === 'string', '缺少排期顺序');
  const rebuilt = await register(plan.design, plan.order);
  requireThat(rebuilt.digest === plan.digest, '登记摘要不一致，规则或排期已变化');
  return rebuilt;
}
export const rowKey = (x) => [x.market, x.pair, x.window, x.slice].join('/');
export function schedule(plan) {
  const c = normalize(plan.design);
  const entries = [];
  for (let i = 0; i < c.markets; i++)
    for (let j = 0; j < c.pairs; j++) {
      const bit = plan.order[i * c.pairs + j];
      for (let k = 0; k < 2; k++)
        for (let s = 0; s < c.segments; s++) {
          entries.push({
            market: market(i),
            pair: j + 1,
            window: k + 1,
            slice: s + 1,
            start: timeAt(c, (2 * j + k) * c.segments + s),
            arm: k === Number(bit) ? 'A' : 'B',
            use: s >= c.wash,
          });
        }
    }
  return entries;
}
export function scheduleCSV(plan) {
  const rows = schedule(plan);
  return (
    [
      'market,pair,window,slice,start,assigned,include,plan_sha256',
      ...rows.map((r) =>
        [r.market, r.pair, r.window, r.slice, r.start, r.arm, Number(r.use), plan.digest].join(','),
      ),
    ].join('\n') + '\n'
  );
}
