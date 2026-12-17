import { defaults, register, schedule, requireThat } from './protocol.js';
import { samplesCSV } from './intake.js';
// These are deliberately constructed teaching cases, not observations.
export const cases = {
  pressure: '接单率与空等同时上升',
  mix: '总盘与典型时段反向',
  steady: '双边改善',
  quiet: '同策略 A/A',
  fault: '排期与采集异常',
  spill: '跨区接单污染',
};
export const notes = {
  pressure: '候选策略放大候选师傅池。接单率提高，也可能让更多师傅在线空等。',
  mix: '高请求量片区有收益，低请求量片区承受损失。检查按请求合并与按时段等权的差距。',
  steady: '三项业务门槛和随机化检验都有机会通过。查看决策单里仍需人工核实的前提。',
  quiet: '模拟两端实际使用相同规则。AB 标签仅用于检查分组流程，时段之间仍有自然波动。',
  fault: '同一份采集里包含重复、缺失、错臂、越界和时间戳错误。清洗区也必须核对排期。',
  spill: '一次集中跨区接单会破坏片区相互隔离的假设，逐窗检查避免整天的平均数掩盖问题。',
};
export async function examplePlan() {
  return register(defaults, '0110101000111001');
}
export function synthetic(plan, kind = 'pressure') {
  requireThat(Object.hasOwn(cases, kind), '示例类型不存在');
  let z = 937;
  const rnd = (n) => {
    z = (z * 48271) % 2147483647;
    return Math.floor((z * n) / 2147483647);
  };
  const c = plan.design;
  const list = schedule(plan).map((r) => {
    const i = Number(r.market.slice(1)) - 1,
      b = r.arm === 'B';
    const peak = (r.pair % 3 === 1 ? 9 : 0) + (r.window === 2 ? 5 : 0);
    const requests = (i === 0 ? 94 : 40 - 3 * i) + rnd(15) + peak;
    const supply = 200 + rnd(100) + (i === 0 ? 140 : 0);
    const hot = i === 0;
    const switchEffect =
      kind === 'mix'
        ? hot
          ? 1150
          : -550
        : kind === 'quiet'
          ? 0
          : kind === 'steady'
            ? 520
            : 470 - (i % 3) * 52;
    const idleEffect =
      kind === 'steady' ? -245 : kind === 'quiet' ? 0 : kind === 'mix' ? 35 : 225 + (i === 2 ? 360 : 0);
    const transient = r.slice === 1 && kind !== 'quiet';
    const local =
      5800 +
      (hot ? 1070 : 50 * i) +
      ((r.pair * 7 + i * 5) % 11) * 105 +
      rnd(650) -
      285 +
      (r.window === 2 ? 110 : 0);
    const rate = local + (b ? switchEffect : 0) + (transient ? (b ? -910 : 360) : 0);
    const burden = 1940 + i * 105 + (b ? idleEffect : 0) + rnd(440) - 220;
    const matched = Math.round((requests * rate) / 10000);
    const spike = kind === 'spill' && r.market === 'M02' && r.pair === 2 && r.window === 1;
    return {
      market: r.market,
      pair: r.pair,
      window: r.window,
      slice: r.slice,
      start: r.start,
      observed: r.arm,
      requests,
      matched,
      supply_min: supply,
      idle_min: Math.round((supply * burden) / 10000),
      cross_matches: Math.round(matched * (spike ? 0.23 : 0.008)),
      plan_sha256: plan.digest,
    };
  });
  if (kind === 'fault') {
    list[1].observed = list[1].observed === 'A' ? 'B' : 'A';
    list[7].matched = list[7].requests + 1;
    list[10].start = list[11].start;
    list.push({ ...list[0] });
    list.splice(4, 1);
  }
  return samplesCSV(list);
}
