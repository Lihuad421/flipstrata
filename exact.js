import { integer, requireThat } from './protocol.js';
// Sorted subset sums of integers. Merge an existing list with its translation.
// For 32 pairs the largest list has only 65,536 elements.
function sums(values) {
  let prev = new Int32Array(1);
  for (const value of values) {
    const n = prev.length,
      next = new Int32Array(2 * n);
    let a = 0,
      b = 0;
    for (let i = 0; i < 2 * n; i++) {
      if (b === n || (a < n && prev[a] <= prev[b] + value)) next[i] = prev[a++];
      else next[i] = prev[b++] + value;
    }
    prev = next;
  }
  return prev;
}
function split(xs) {
  const pivot = Math.ceil(xs.length / 2);
  return [sums(xs.slice(0, pivot)), sums(xs.slice(pivot))];
}
// # {(a,b) | left[a] + right[b] <= bound} with a descending frontier.
function below([left, right], bound) {
  let j = right.length - 1,
    count = 0;
  for (let i = 0; i < left.length; i++) {
    while (j >= 0 && left[i] + right[j] > bound) j--;
    if (j < 0) break;
    count += j + 1;
  }
  return count;
}
const sum = (xs) => xs.reduce((s, v) => s + v, 0);
function validate(xs) {
  requireThat(Array.isArray(xs), '请提供配对差数组');
  integer(xs.length, 1, 32, '时段对数');
  xs.forEach((x) => integer(x, -10000, 10000, '配对百分点差（bp）'));
}
// Flip the signs in subset U. Its sum becomes S - 2 * sum(U).
// With oriented S > 0 the two inclusive tails are complementary copies.
// All calculations for the count use integer basis points and safe integers.
function tails(xs, tau) {
  const d = xs.map((x) => x - tau),
    s = sum(d);
  if (s === 0) return 2 ** xs.length;
  return 2 * below(split(s > 0 ? d : d.map((x) => -x)), 0);
}
export function testAt(xs, tau = 0) {
  validate(xs);
  integer(tau, -10000, 10000, '假设差值');
  const count = tails(xs, tau),
    space = 2 ** xs.length;
  return { count, space, p: count / space };
}
// Invert exact tests on an integer 1 bp grid under a constant additive effect.
// Left of the observed mean each subset contributes iff mean(U) <= tau.
// Monotonicity on each half permits two binary searches without rounding means.
export function invert(xs, alpha = 50) {
  validate(xs);
  integer(alpha, 1, 999, '显著性水平（千分数）');
  const n = xs.length,
    space = 2 ** n,
    S = sum(xs);
  const include = (tau) => tails(xs, tau) * 1000 > alpha * space;
  let l = -10000,
    h = Math.ceil(S / n);
  while (l < h) {
    const m = Math.floor((l + h) / 2);
    if (m * n >= S || include(m)) h = m;
    else l = m + 1;
  }
  const lo = l;
  l = Math.floor(S / n);
  h = 10000;
  while (l < h) {
    const m = Math.ceil((l + h) / 2);
    if (m * n <= S || include(m)) l = m;
    else h = m - 1;
  }
  return { lo: lo <= h ? lo : null, hi: lo <= h ? h : null, step: 1, alpha };
}
// Distribution of the equal-pair mean under all possible switches.
// Bins are centered on zero and symmetric, with exact integer counts.
export function histogram(xs, half = 16) {
  validate(xs);
  integer(half, 2, 40, '直方图半宽');
  const S = sum(xs),
    max = sum(xs.map(Math.abs)),
    n = xs.length;
  const width = Math.max(1, Math.ceil(max / (n * half)));
  const pair = split(xs);
  let prev = 0;
  const bins = [];
  // Pairing a subset with its complement makes 2U-S identical in law to S-2U.
  // An exact half-step belongs to the more distant bin to preserve symmetry.
  for (let k = -half; k <= half; k++) {
    const twice = S * 2 + (2 * k + 1) * width * n;
    const cumulative = below(pair, Math.floor((twice - (k < 0 ? 0 : 1)) / 4));
    bins.push({ center: k * width, count: cumulative - prev });
    prev = cumulative;
  }
  requireThat(prev === 2 ** n, '直方图计数不完整');
  return { width, bins };
}
export function evidence(xs, alpha) {
  return { ...testAt(xs), effect: sum(xs) / xs.length, interval: invert(xs, alpha), hist: histogram(xs) };
}
