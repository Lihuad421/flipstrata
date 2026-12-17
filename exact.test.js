import test from 'node:test';
import assert from 'node:assert/strict';
import { testAt, invert, histogram, evidence } from './exact.js';
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
function distribution(xs, tau) {
  let out = [0];
  for (const v of xs) out = out.flatMap((x) => [x + v - tau, x - v + tau]);
  return out;
}
function brute(xs, tau = 0) {
  const real = Math.abs(sum(xs) - xs.length * tau);
  return distribution(xs, tau).filter((x) => Math.abs(x) >= real).length;
}
let seed = 1341;
const rnd = () => (seed = (seed * 48271) % 2147483647);
test('meet in the middle matches all permutations on ties, negative means and nonzero nulls', () => {
  for (let k = 0; k < 120; k++) {
    const xs = Array.from({ length: 1 + (rnd() % 11) }, () => (rnd() % 41) - 20);
    for (const tau of [-11, 0, 3, 12]) {
      const r = testAt(xs, tau);
      assert.equal(r.count, brute(xs, tau));
      assert.equal(r.p, r.count / 2 ** xs.length);
    }
  }
});
test('integer inversion agrees with every grid point, inclusive ties and rejection at equality', () => {
  for (let k = 0; k < 45; k++) {
    const xs = Array.from({ length: 4 + (rnd() % 6) }, () => (rnd() % 21) - 10);
    const alpha = [10, 50, 100, 125, 250][k % 5],
      ci = invert(xs, alpha);
    for (let tau = -13; tau <= 13; tau++) {
      const include = brute(xs, tau) * 1000 > alpha * 2 ** xs.length;
      assert.equal(
        ci.lo !== null && ci.lo <= tau && tau <= ci.hi,
        include,
        JSON.stringify({ xs, ci, tau }),
      );
    }
  }
  assert.deepEqual(invert([0, 0, 0, 0], 125), { lo: 0, hi: 0, alpha: 125, step: 1 });
});
test('with too few pairs the entire grid remains compatible', () => {
  const xs = [-9, 12, -34, 3, 19];
  assert.deepEqual(invert(xs, 50), { lo: -10000, hi: 10000, step: 1, alpha: 50 });
});
test('all zeros have p=1. Ties at the observed statistic count in both tails', () => {
  assert.equal(testAt(Array(16).fill(0)).p, 1);
  assert.equal(testAt([9, -9]).p, 1);
  assert.equal(testAt([1, 1, 1, 0, 0]).count, 8);
  assert.equal(testAt([-1, -1, -1, -1]).count, 2);
});
test('swapping the labels flips the effect and both limits without changing significance', () => {
  const xs = [200, 21, 54, 13, 11, 42, 221, -36, 18, 35];
  const a = evidence(xs, 50),
    b = evidence(
      xs.map((v) => -v),
      50,
    );
  assert.equal(a.p, b.p);
  assert.equal(a.effect, -b.effect);
  assert.equal(a.interval.lo, -b.interval.hi);
  assert.equal(a.interval.hi, -b.interval.lo);
});
test('histogram preserves every allocation, symmetry and half-step boundary values', () => {
  for (let k = 0; k < 55; k++) {
    const xs = Array.from({ length: 1 + (rnd() % 11) }, () => (rnd() % 24) - 12);
    const n = xs.length,
      { width, bins } = histogram(xs, 6);
    const bruteBins = Array(bins.length).fill(0);
    for (const x of distribution(xs, 0)) {
      const bin = Math.sign(x) * Math.floor((2 * Math.abs(x) + n * width) / (2 * n * width));
      bruteBins[6 + bin]++;
    }
    assert.deepEqual(
      bins.map((x) => x.count),
      bruteBins,
    );
    assert.deepEqual(bruteBins, [...bruteBins].reverse());
    assert.equal(sum(bruteBins), 2 ** n);
  }
});
test('32 pairs handle more than four billion signs and avoid signed integer wraparound', () => {
  const xs = Array(32).fill(10000),
    r = evidence(xs, 50);
  assert.equal(r.space, 4294967296);
  assert.equal(r.count, 2);
  assert.equal(r.interval.lo, 10000);
  assert.equal(r.interval.hi, 10000);
  assert.equal(sum(r.hist.bins.map((x) => x.count)), r.space);
  const varied = Array.from({ length: 32 }, (_, i) => (i % 2 ? 7500 : -2000));
  assert.equal(testAt(varied).count, testAt(varied.map((x) => -x)).count);
});
test('invalid basis points and unregistered dimensions fail fast', () => {
  for (const x of [[], [NaN], [10.1], Array(33).fill(0), [10001]]) assert.throws(() => testAt(x));
  assert.throws(() => invert([2, 4], 0));
  assert.throws(() => testAt([1, 2], 0.1));
});
