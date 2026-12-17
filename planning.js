import { budget, integer, normalize } from './protocol.js';
import { testAt } from './exact.js';
// Scenario planning only. A paired noise scale is supplied externally.
// Common synthetic draws keep adjacent points on the curve comparable.
export function powerSketch(design, noise = 450, iterations = 240, progress = () => {}) {
  const c = normalize(design);
  integer(noise, 10, 3500, '配对差标准差（bp）');
  integer(iterations, 20, 1000, '模拟次数');
  const n = budget(c).units;
  let seed = 20831;
  function uniform() {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  }
  const normal = () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
  const effects = [...new Set([0, Math.round(c.gain / 2), c.gain, Math.round(c.gain * 1.5), 2 * c.gain])];
  const points = effects.map((effect) => ({ effect, rejections: 0, qualified: 0 }));
  for (let k = 0; k < iterations; k++) {
    const residual = Array.from({ length: n }, () => Math.round(noise * normal()));
    for (const point of points) {
      const d = residual.map((x) => Math.min(10000, Math.max(-10000, x + point.effect)));
      const result = testAt(d);
      if (result.count * 1000 <= c.alpha * result.space) {
        point.rejections++;
        if (d.reduce((x, y) => x + y, 0) >= c.gain * n) point.qualified++;
      }
    }
    if ((k + 1) % 20 === 0) progress(k + 1, iterations);
  }
  return {
    noise,
    iterations,
    n,
    points: points.map((p) => ({ ...p, rate: p.rejections / iterations, both: p.qualified / iterations })),
    maxSE: 0.5 / Math.sqrt(iterations),
  };
}
