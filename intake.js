import { rowKey, schedule, requireThat } from './protocol.js';
export const columns = [
  'market',
  'pair',
  'window',
  'slice',
  'start',
  'observed',
  'requests',
  'matched',
  'supply_min',
  'idle_min',
  'cross_matches',
  'plan_sha256',
];
const header = columns.join(',');
const nums = ['pair', 'window', 'slice', 'requests', 'matched', 'supply_min', 'idle_min', 'cross_matches'];
const integral = (v) => (/^(?:0|[1-9]\d{0,8})$/.test(v) ? Number(v) : NaN);
export function samplesCSV(rows) {
  return [header, ...rows.map((r) => columns.map((k) => r[k]).join(','))].join('\n') + '\n';
}
export function template(plan) {
  return samplesCSV(
    schedule(plan).map(({ market, pair, window, slice, start }) => ({
      market,
      pair,
      window,
      slice,
      start,
      plan_sha256: plan.digest,
    })),
  );
}
const labels = {
  width: '列数不符',
  key: '时段键不在计划中',
  repeat: '同一时段出现多次',
  digest: '方案摘要不匹配',
  time: '起始时间错位',
  arm: '实际策略与排期不符',
  value: '计数越界或非整数',
  missing: '时间片缺失',
  empty: '有效窗口没有请求或在线分钟',
  spill: '跨区接单占比超过上限',
};
export function inspect(plan, raw) {
  requireThat(typeof raw === 'string' && raw.length <= 350000, '仅接受 350 KB 内的汇总 CSV');
  const lines = raw
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split(/\r?\n/);
  requireThat(lines[0]?.trim() === header, '请先下载空白模板，保留首行列名及顺序');
  requireThat(lines.length <= 1200, '行数超过上限，请检查重复数据');
  const calendar = schedule(plan),
    keys = new Map(calendar.map((x) => [rowKey(x), x]));
  const seen = new Set(),
    valid = new Map(),
    issues = [];
  const issue = (type, line, expected, details = '') =>
    issues.push({ type, line, key: expected ? rowKey(expected) : '', message: labels[type], details });
  let supplied = 0;
  for (let j = 1; j < lines.length; j++) {
    if (!lines[j].trim()) continue;
    supplied++;
    const line = j + 1,
      fields = lines[j].split(',').map((s) => s.trim());
    if (fields.length !== columns.length) {
      issue('width', line);
      continue;
    }
    const x = Object.fromEntries(columns.map((k, i) => [k, fields[i]]));
    for (const k of nums) x[k] = integral(x[k]);
    const key = rowKey(x),
      wanted = keys.get(key);
    if (!wanted) {
      issue('key', line);
      continue;
    }
    if (seen.has(key)) {
      issue('repeat', line, wanted);
      continue;
    }
    seen.add(key);
    const before = issues.length;
    if (x.plan_sha256 !== plan.digest) issue('digest', line, wanted);
    if (x.start !== wanted.start) issue('time', line, wanted, wanted.start);
    if (x.observed !== wanted.arm) issue('arm', line, wanted, '预期 ' + wanted.arm);
    if (
      nums.some((k) => !Number.isInteger(x[k]) || x[k] > 10000000) ||
      x.matched > x.requests ||
      x.idle_min > x.supply_min ||
      x.cross_matches > x.matched ||
      (x.matched > 0 && x.supply_min === 0)
    )
      issue('value', line, wanted);
    if (issues.length === before) valid.set(key, x);
  }
  for (const item of calendar) if (!seen.has(rowKey(item))) issue('missing', null, item, item.start);
  const ordered = calendar.map((r) => valid.get(rowKey(r))).filter(Boolean);
  let peakSpill = 0;
  if (!issues.length) {
    const { segments, wash, spill } = plan.design;
    for (let i = 0; i < ordered.length; i += segments) {
      const all = ordered.slice(i, i + segments),
        retained = all.slice(wash);
      if (!retained.some((r) => r.requests > 0) || !retained.some((r) => r.supply_min > 0))
        issue('empty', null, all[wash]);
      const m = all.reduce((a, r) => a + r.matched, 0),
        cross = all.reduce((a, r) => a + r.cross_matches, 0);
      if (m) peakSpill = Math.max(peakSpill, (cross / m) * 10000);
      if (cross * 10000 > spill * m) issue('spill', null, all[0], cross + ' / ' + m);
    }
  }
  return {
    ok: !issues.length,
    supplied,
    expected: calendar.length,
    valid: ordered.length,
    peakSpill,
    issues,
    rows: ordered,
  };
}
