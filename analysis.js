import { evidence } from './exact.js';
import { market, requireThat, normalize } from './protocol.js';
export const sum = (rows, select) => rows.reduce((acc, r) => acc + select(r), 0);
export const mean = (rows, select) => sum(rows, select) / rows.length;
const round = (k, n) => Math.floor((20000 * k + n) / (2 * n));
function windowMetrics(rows, start) {
  const total = (k) => sum(rows, (r) => r[k]);
  const requests = total('requests'),
    matched = total('matched');
  const online = total('supply_min'),
    idle = total('idle_min');
  if (!requests || !online) return null;
  return {
    start,
    retainedFrom: rows[0].start,
    requests,
    matched,
    online,
    idle,
    rate: round(matched, requests),
    burden: round(idle, online),
  };
}
export function paired(c, rows, wash = c.wash) {
  const x = [];
  for (let i = 0; i < rows.length; i += 2 * c.segments) {
    const raw = rows.slice(i, i + 2 * c.segments);
    const a = raw.filter((r) => r.observed === 'A' && r.slice > wash);
    const b = raw.filter((r) => r.observed === 'B' && r.slice > wash);
    const A = windowMetrics(a, raw.find((x) => x.observed === 'A').start),
      B = windowMetrics(b, raw.find((x) => x.observed === 'B').start);
    if (!A || !B) return null;
    x.push({
      market: raw[0].market,
      pair: raw[0].pair,
      order: raw[0].observed + raw.at(-1).observed,
      A,
      B,
      lift: B.rate - A.rate,
      idle: B.burden - A.burden,
    });
  }
  return x;
}
export function metrics(c, rows, wash = c.wash) {
  const pairs = paired(c, rows, wash);
  if (!pairs) return null;
  const zones = Array.from({ length: c.markets }, (_, i) => {
    const local = pairs.filter((r) => r.market === market(i));
    return {
      market: market(i),
      lift: mean(local, (r) => r.lift),
      idle: mean(local, (r) => r.idle),
      orders: sum(local, (r) => r.A.requests + r.B.requests),
    };
  });
  const rate = (k) => (sum(pairs, (r) => r[k].matched) / sum(pairs, (r) => r[k].requests)) * 10000;
  return {
    wash,
    pairs,
    zones,
    lift: mean(pairs, (r) => r.lift),
    idle: mean(pairs, (r) => r.idle),
    pooled: rate('B') - rate('A'),
    requests: sum(pairs, (r) => r.A.requests + r.B.requests),
  };
}
// Split the discrepancy between a demand-weighted and a pair-weighted decision.
// Shares are defined inside each arm. No causal interpretation of composition.
export function decompose(pairs) {
  const n = pairs.length,
    ta = sum(pairs, (r) => r.A.requests),
    tb = sum(pairs, (r) => r.B.requests);
  const parts = pairs.map((r) => {
    const a = (r.A.matched / r.A.requests) * 10000,
      b = (r.B.matched / r.B.requests) * 10000;
    const w = r.A.requests / ta,
      v = r.B.requests / tb;
    return {
      market: r.market,
      pair: r.pair,
      mix: ((v - w) * (a + b)) / 2,
      volume: ((w + v) / 2 - 1 / n) * (b - a),
      rounding: (b - a - r.lift) / n,
    };
  });
  return {
    mix: sum(parts, (r) => r.mix),
    volume: sum(parts, (r) => r.volume),
    rounding: sum(parts, (r) => r.rounding),
    parts,
  };
}
export function influence(pairs, boundary) {
  const sorted = pairs.slice().sort((a, b) => b.lift - a.lift);
  let total = sum(pairs, (r) => r.lift),
    k = 0;
  while (k < pairs.length - 1 && total >= (pairs.length - k) * boundary) {
    total -= sorted[k++].lift;
  }
  const below = total < (pairs.length - k) * boundary;
  const strongest = sorted[0];
  const drop = (sum(pairs, (r) => r.lift) - strongest.lift) / (pairs.length - 1);
  return {
    strongest: { market: strongest.market, pair: strongest.pair },
    drop,
    toBreak: below ? k : null,
    positive: pairs.filter((r) => r.lift > 0).length,
  };
}
export function verdict(c, primary, proof) {
  const weakest = primary.zones.reduce((a, b) => (a.lift <= b.lift ? a : b));
  const gates = [
    { id: 'gain', ok: primary.lift >= c.gain, value: primary.lift, threshold: c.gain },
    {
      id: 'test',
      ok: proof.count * 1000 <= proof.space * c.alpha,
      value: proof.p,
      threshold: c.alpha / 1000,
    },
    { id: 'idle', ok: primary.idle <= c.idle, value: primary.idle, threshold: c.idle },
    {
      id: 'floor',
      ok: weakest.lift >= c.floor,
      value: weakest.lift,
      threshold: c.floor,
      market: weakest.market,
    },
  ];
  const reasons = gates.filter((g) => !g.ok).map((g) => g.id);
  const action =
    reasons.includes('idle') || reasons.includes('floor') ? 'stop' : reasons.length ? 'learn' : 'pilot';
  return { action, gates, reasons };
}
export function analyze(input, rows) {
  const c = normalize(input);
  const primary = metrics(c, rows);
  requireThat(primary && primary.pairs.length === c.markets * c.pairs, '有效对数不足');
  const proof = evidence(
    primary.pairs.map((x) => x.lift),
    c.alpha,
  );
  const sensitivity = Array.from({ length: c.segments - 1 }, (_, wash) => {
    const other = metrics(c, rows, wash);
    return other
      ? { wash, requests: other.requests, lift: other.lift, idle: other.idle }
      : { wash, requests: null, lift: null, idle: null };
  });
  return {
    primary,
    proof,
    parts: decompose(primary.pairs),
    robustness: influence(primary.pairs, c.gain),
    sensitivity,
    decision: verdict(c, primary, proof),
  };
}
