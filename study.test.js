import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaults,
  register,
  validatePlan,
  budget,
  normalize,
  timeAt,
  schedule,
  scheduleCSV,
  canonical,
} from './protocol.js';
import { examplePlan, synthetic, cases } from './fixtures.js';
import { inspect, samplesCSV, template } from './intake.js';
import { runStudy, memo, replay, disposition, issueCSV, gateText } from './record.js';
import { analyze, metrics, influence, verdict } from './analysis.js';
import { powerSketch } from './planning.js';
import { shell } from './pages.js';
const plan = await examplePlan();
const run = async (kind) => runStudy(plan, synthetic(plan, kind), kind);
const raw = synthetic(plan);
const rows = inspect(plan, raw).rows;
test('schedule uses paired independent bits, includes the right first slices after every boundary', () => {
  const b = budget(defaults);
  assert.equal(b.units, 16);
  assert.equal(b.rows, 192);
  assert.equal(b.usable, 160);
  assert.equal(b.space, 65536);
  assert.equal(b.end, '2026-11-07T16:00');
  assert.equal(budget({ ...defaults, markets: 2, pairs: 2 }).reachable, false);
  const s = schedule(plan);
  for (let j = 0; j < s.length; j += 12) {
    assert.deepEqual(
      s.slice(j, j + 12).map((r) => r.use),
      Array.from({ length: 12 }, (_, i) => i % 6 > 0),
    );
    assert.notEqual(s[j].arm, s[j + 6].arm);
  }
  assert.equal(s[11].arm, s[12].arm);
  assert.equal(s[12].use, false);
  assert.ok(scheduleCSV(plan).includes(plan.digest));
});
test('date and numeric input checks include leap day rollover and 32 pair limit', () => {
  const d = { ...defaults, start: '2028-02-29T23:50' };
  assert.equal(timeAt(normalize(d), 1), '2028-03-01T00:00');
  for (const bad of [
    { start: '2025-02-29T12:00' },
    { start: '2028-02-29T12:41' },
    { code: '=1+2' },
    { markets: 7, pairs: 6 },
    { floor: 1 },
    { gain: 0 },
    { unknown: 1 },
    { wash: 5 },
    { alpha: 1000 },
    { pairs: 2.8 },
  ])
    assert.throws(() => normalize({ ...defaults, ...bad }));
});
test('registration binds timing, policy order and business thresholds but not JSON key order', async () => {
  const reverse = Object.fromEntries(Object.entries(defaults).reverse());
  assert.deepEqual(await register(reverse, plan.order), plan);
  assert.equal(canonical({ a: 1, b: 2 }), canonical({ b: 2, a: 1 }));
  for (const mutation of [
    (x) => (x.design.wash = 2),
    (x) => (x.design.gain = 210),
    (x) => (x.order = x.order.split('').reverse().join('')),
    (x) => (x.digest = 'abc'),
    (x) => (x.design.__unknown = 2),
  ]) {
    const copy = structuredClone(plan);
    mutation(copy);
    await assert.rejects(validatePlan(copy));
  }
  assert.equal((await register(defaults)).order.length, 16);
});
test('a template contains no fabricated execution confirmations', () => {
  const t = template(plan).trim().split('\n');
  assert.equal(t.length, 193);
  assert.deepEqual(t[1].split(',').slice(5, 11), Array(6).fill(''));
  assert.equal(inspect(plan, t.join('\n')).ok, false);
});
test('read order, BOM and LF versus CRLF leave the reconstructed study unchanged', async () => {
  const [head, ...data] = raw.trim().split('\n');
  const a = await runStudy(plan, raw);
  const b = await runStudy(plan, '\uFEFF' + [head, ...data.reverse()].join('\r\n'));
  assert.deepEqual(a.archive, b.archive);
  assert.deepEqual(await replay(JSON.parse(JSON.stringify(a.archive))), a);
});
test('a changed count, decision, date, digest or origin is detected by full re-evaluation', async () => {
  const study = await run('pressure');
  for (const change of [
    (x) => x.result.primary.lift++,
    (x) => (x.origin = 'steady'),
    (x) => x.quality.expected--,
    (x) => (x.plan.design.start = '2026-11-08T08:00'),
    (x) => (x.observations = x.observations.replace('M01', 'M09')),
    (x) => (x.result.decision.action = 'pilot'),
    (x) => (x.digest = '0'),
    (x) => (x.extra = 4),
  ]) {
    const copy = structuredClone(study.archive);
    change(copy);
    await assert.rejects(replay(copy));
  }
});
test('bad data suppresses inference even if the raw row count is right', async () => {
  const f = await run('fault');
  assert.equal(f.quality.supplied, f.quality.expected);
  assert.equal(f.result, null);
  assert.equal(f.archive, null);
  assert.deepEqual(f.quality.issues.map((x) => x.type).sort(), [
    'arm',
    'missing',
    'repeat',
    'time',
    'value',
  ]);
  assert.match(issueCSV(f.quality), /missing/);
  assert.doesNotMatch(memo(f), /双侧尾部/);
});
test('contamination is checked at each whole window, including washed-out records', async () => {
  const x = await run('spill');
  assert.equal(x.result, null);
  assert.equal(x.quality.issues[0].type, 'spill');
  const bad = structuredClone(rows);
  bad[0].cross_matches = bad[0].matched;
  assert.equal(inspect(plan, samplesCSV(bad)).issues[0].type, 'spill');
});
test('unknown keys, summary count bounds, disclosure through unused columns and negative numbers are blocked', () => {
  for (const r of [
    { market: 'ALL' },
    { requests: -1 },
    { requests: '=1+1' },
    { observed: '<script>' },
    { idle_min: 999999 },
    { cross_matches: 5000 },
    { plan_sha256: '' },
    { requests: 1e8 },
    { requests: '1.4' },
    { matched: 300 },
    { pair: '01' },
    { supply_min: 0, idle_min: 0 },
  ]) {
    const mutant = structuredClone(rows);
    Object.assign(mutant[0], r);
    assert.equal(inspect(plan, samplesCSV(mutant)).ok, false);
  }
  assert.throws(() => inspect(plan, raw.replace('market,', 'market,name,')));
  assert.throws(() => inspect(plan, 'x'.repeat(350001)));
});
test('zero retained requests or online minutes invalidates the whole analysis', () => {
  const bad = structuredClone(rows);
  for (const r of bad.slice(1, 6)) Object.assign(r, { requests: 0, matched: 0, cross_matches: 0 });
  assert.equal(inspect(plan, samplesCSV(bad)).issues[0].type, 'empty');
  assert.equal(metrics(defaults, bad), null);
});
test('the time shown on a card is the actual opening. Retention starts ten minutes later', () => {
  const x = metrics(defaults, rows);
  assert.equal(x.pairs[0].A.start, '2026-11-07T08:00');
  assert.equal(x.pairs[0].A.retainedFrom, '2026-11-07T08:10');
});
test('default passes the statistical test yet fails the provider protection threshold', async () => {
  const { result: r } = await run('pressure');
  assert.equal(r.primary.requests, 10155);
  assert.equal(r.primary.lift, 382.0625);
  assert.equal(r.primary.idle, 306.8125);
  assert.equal(r.proof.count, 2);
  assert.deepEqual(r.decision.reasons, ['idle']);
  assert.equal(r.decision.action, 'stop');
  assert.ok(r.sensitivity[0].lift < defaults.gain);
  assert.equal(r.sensitivity[defaults.wash].lift, r.primary.lift);
  assert.equal(r.robustness.toBreak, 14);
});
test('pooled and pair-weighted estimates can point in opposite directions. The decomposition reconciles', async () => {
  for (const k of ['mix', 'pressure', 'steady', 'quiet']) {
    const { result: r } = await run(k),
      p = r.primary,
      d = r.parts;
    assert.ok(Math.abs(p.pooled - p.lift - d.volume - d.mix - d.rounding) < 1e-9);
    if (k === 'mix') {
      assert.ok(p.pooled > 0 && p.lift < 0);
      assert.ok(r.decision.reasons.includes('floor'));
    }
  }
});
test('minimum deletions to break a mean handles already-below, tied and impossible cases', () => {
  const make = (xs) => xs.map((lift, i) => ({ market: 'M01', pair: i + 1, lift }));
  assert.equal(influence(make([5, 10, 15]), 11).toBreak, 0);
  assert.equal(influence(make([5, 10, 15]), 10).toBreak, 1);
  assert.equal(influence(make([5, 10, 15]), 5).toBreak, null);
  assert.equal(influence(make([2, 10, 10, 10]), 6).toBreak, 3);
});
test('guardrails include exact boundaries and expose a nominal tie caused by rounding', () => {
  const p = { lift: 200, idle: 150, zones: [{ lift: -200, market: 'M01' }] };
  const proof = { count: 5, space: 100, p: 0.05 };
  assert.equal(verdict(defaults, p, proof).action, 'pilot');
  p.idle = 150.0625;
  const d = verdict(defaults, p, proof);
  assert.equal(d.action, 'stop');
  assert.notEqual(gateText(d.gates[2]).value, '+1.50 pp');
});
test('A/A and the synthetic pilot take different routes. Review flags cannot override an adverse outcome', async () => {
  const pilot = await run('steady'),
    hold = await run('pressure'),
    neutral = await run('quiet');
  assert.equal(neutral.result.decision.action, 'learn');
  assert.equal(pilot.result.decision.action, 'pilot');
  assert.equal(disposition(pilot, [true, false, true]), '待核对试点前提');
  assert.equal(disposition(pilot, [true, true, true]), '可评审小流量试点');
  assert.equal(disposition(hold, [true, true, true]), '暂缓推广');
  assert.match(memo(pilot), /合成演练/);
});
test('fixed planning draws support scenario comparisons but do not modify the registered experiment', () => {
  const old = JSON.stringify(plan);
  const p = powerSketch(defaults, 450, 40);
  assert.deepEqual(p, powerSketch(defaults, 450, 40));
  assert.equal(p.points[0].effect, 0);
  assert.ok(p.points.every((x) => x.qualified <= x.rejections));
  assert.equal(old, JSON.stringify(plan));
  assert.equal(
    powerSketch({ ...defaults, markets: 2, pairs: 2 }, 450, 20).points.every((x) => x.rate === 0),
    true,
  );
});
test('all six case types plus a fresh enrollment render five pages, with no missing values', async () => {
  for (const kind of [...Object.keys(cases), null]) {
    const study = kind ? await run(kind) : null;
    for (const tab of ['brief', 'design', 'qa', 'inference', 'handoff']) {
      const html = shell({
        study,
        plan,
        tab,
        index: 2,
        flags: [false, false, false],
        noise: 450,
        observed: study?.result ? rows : null,
      });
      assert.doesNotMatch(html, /undefined|NaN|Infinity/);
      assert.match(html, /FlipStrata/);
    }
  }
});
