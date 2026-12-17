import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { register, validatePlan, defaults, budget, scheduleCSV, requireThat } from './protocol.js';
import { cases, synthetic, examplePlan } from './fixtures.js';
import { template } from './intake.js';
import { memo, runStudy, replay, decisions } from './record.js';
import { evidence } from './exact.js';

const usage = `FlipStrata · Node.js 22+
  node cli.js example [--case pressure|mix|steady|quiet|fault|spill] [--plan plan.json]
  node cli.js design                         # copy baseline design
  node cli.js register --design design.json  # fresh AB/BA assignment
  node cli.js demo-plan                      # deterministic example only
  node cli.js schedule|template --plan plan.json
  node cli.js analyze|memo --plan plan.json --data results.csv
  node cli.js report [--case pressure]       # synthetic replay bundle
  node cli.js verify --input study.json
  node cli.js benchmark                       # exact 32-pair reference
  --out path  Save UTF-8 without overwriting an existing file. Exit code 2 means invalid observations.`;
const read = (path) => {
  requireThat(
    path && statSync(path).isFile() && statSync(path).size <= 1500000,
    '请提供不超过 1.5 MB 的本地文件',
  );
  return readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
};
try {
  const {
    values: v,
    positionals: [cmd, ...extra],
  } = parseArgs({
    allowPositionals: true,
    options: {
      ...Object.fromEntries(
        ['case', 'plan', 'design', 'data', 'out', 'input'].map((k) => [k, { type: 'string' }]),
      ),
      help: { type: 'boolean' },
    },
  });
  requireThat(!extra.length, '多余的位置参数');
  const emit = (data) => {
    const str = typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n';
    if (v.out) writeFileSync(v.out, str, { flag: 'wx', encoding: 'utf8' });
    else process.stdout.write(str);
  };
  const plan = async () => {
    requireThat(v.plan, '请指定 --plan');
    return validatePlan(JSON.parse(read(v.plan)));
  };
  const sample = v.case ?? 'pressure';
  if (!cmd || v.help) console.log(usage);
  else if (cmd === 'design') emit(defaults);
  else if (cmd === 'register') {
    requireThat(v.design, '请指定 --design');
    const p = await register(JSON.parse(read(v.design)));
    if (!budget(p.design).reachable) console.error('注意：即使没有并列，最小双侧 p 值也无法达到门槛');
    emit(p);
  } else if (cmd === 'demo-plan') emit(await examplePlan());
  else if (cmd === 'schedule') emit(scheduleCSV(await plan()));
  else if (cmd === 'template') emit(template(await plan()));
  else if (cmd === 'example') {
    requireThat(Object.hasOwn(cases, sample), '未知示例');
    emit(synthetic(v.plan ? await plan() : await examplePlan(), sample));
  } else if (['memo', 'analyze', 'report'].includes(cmd)) {
    const demo = cmd === 'report';
    requireThat(
      demo ? !v.plan && !v.data : !v.case && v.plan && v.data,
      '自有汇总需要 --plan 和 --data，演练报告只用 --case',
    );
    const p = demo ? await examplePlan() : await plan();
    const study = await runStudy(p, demo ? synthetic(p, sample) : read(v.data), demo ? sample : 'import');
    emit(cmd === 'memo' ? memo(study) : (study.archive ?? study.quality));
    if (!study.result) process.exitCode = 2;
  } else if (cmd === 'verify') {
    const study = await replay(JSON.parse(read(v.input)));
    emit({
      ok: true,
      code: study.plan.design.code,
      digest: study.archive.digest,
      action: decisions[study.result.decision.action],
    });
  } else if (cmd === 'benchmark') {
    const d = Array.from({ length: 32 }, (_, i) => ((i * 279 + 18) % 900) - 300);
    const start = performance.now(),
      r = evidence(d, 50);
    emit({
      pairs: d.length,
      space: r.space,
      extreme: r.count,
      meanBp: r.effect,
      p: r.p,
      interval: r.interval,
      elapsedMs: Math.round(performance.now() - start),
    });
  } else throw Error(usage);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
