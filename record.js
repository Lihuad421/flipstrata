import { fingerprint, canonical, requireThat, validatePlan, budget } from './protocol.js';
import { inspect, samplesCSV } from './intake.js';
import { analyze } from './analysis.js';
import { cases, notes, synthetic } from './fixtures.js';
export const decisions = {
  stop: '暂缓推广',
  learn: '继续验证',
  pilot: '可评审小流量试点',
  blocked: '暂停计算',
};
export const gateNames = {
  gain: '接单率最低增益',
  test: '双侧随机化检验',
  idle: '空等占比增幅上限',
  floor: '最弱片区的底线',
};
export const assumptionLabels = [
  '排期和门槛在观测前已固定，未挑选顺序或中途窥看后停试',
  '片区间供给与需求近似独立，跨区比与流动日志均已复查',
  '清洗长度覆盖已知残留，已按请求发生时刻归属并等待十分钟结果成熟',
];
export const describe = {
  stop: '至少一项保护条件未过。维持原分单规则，先复盘受损片区与师傅在线空等。',
  learn: '收益或证据未达登记门槛。保留当前结果，若要再测，请另行登记新排期。',
  pilot: '仅可提交下一轮独立试点评审。先确认隔离、残留与执行日志，再决定是否扩大。',
  blocked: '下载并检查排期与异常清单。补齐原始记录或重新排期，不能按结果删除时段。',
};
export const fmt = (bp, d = 2) => (bp === null ? '—' : (bp > 0 ? '+' : '') + (bp / 100).toFixed(d) + ' pp');
export const percent = (bp) => (bp / 100).toFixed(2) + '%';
export const probability = (p) =>
  p === 0 ? '0' : p < 0.00001 ? p.toExponential(3) : p.toFixed(5).replace(/0+$/, '').replace(/\.$/, '');
export const unit = (x) => x.toLocaleString('en-US');
export function gateText(g) {
  const upper = ['test', 'idle'].includes(g.id);
  const format = g.id === 'test' ? probability : fmt;
  return {
    name: gateNames[g.id] + (g.market ? ' · ' + g.market : ''),
    limit: (upper ? '≤ ' : '≥ ') + format(g.threshold),
    value:
      format(g.value) === format(g.threshold) && g.value !== g.threshold
        ? g.id === 'test'
          ? g.value.toPrecision(11)
          : fmt(g.value, 5)
        : format(g.value),
  };
}
export async function runStudy(file, csv, origin = 'import') {
  const plan = await validatePlan(file);
  requireThat(origin === 'import' || Object.hasOwn(cases, origin), '未知数据来源');
  const { rows, ...quality } = inspect(plan, csv);
  if (!quality.ok) return { origin, plan, quality, result: null, archive: null };
  const observations = samplesCSV(rows);
  // Do not lose the synthetic label when an example makes a CSV round trip.
  if (origin === 'import')
    origin = Object.keys(cases).find((k) => synthetic(plan, k) === observations) ?? origin;
  if (origin !== 'import') requireThat(synthetic(plan, origin) === observations, '合成样本与来源不一致');
  const result = analyze(plan.design, rows);
  const body = { format: 'flipstrata/study-v1', origin, plan, observations, quality, result };
  return { origin, plan, quality, result, archive: { ...body, digest: await fingerprint(body) } };
}
export async function replay(record) {
  requireThat(record?.format === 'flipstrata/study-v1', '请选择有效的实验复核包');
  const check = await runStudy(record.plan, record.observations, record.origin);
  requireThat(
    check.archive && canonical(check.archive) === canonical(record),
    '复算失败，数据、门槛或结果不一致',
  );
  return check;
}
export function issueCSV(q) {
  return (
    [
      'kind,source_line,expected_key,detail',
      ...q.issues.map((x) => [x.type, x.line ?? '', x.key, x.details].join(',')),
    ].join('\n') + '\n'
  );
}
export function disposition(study, flags) {
  const act = study.result?.decision.action ?? 'blocked';
  if (act !== 'pilot') return decisions[act];
  return flags.every(Boolean) ? decisions.pilot : '待核对试点前提';
}
export function memo(study, flags = assumptionLabels.map(() => false)) {
  requireThat(flags.length === 3 && flags.every((x) => typeof x === 'boolean'), '请逐项确认前提');
  const { origin, plan, quality: q, result, archive } = study;
  const c = plan.design,
    b = budget(c),
    act = result?.decision.action ?? 'blocked';
  const lines = [
    '# ' + c.code + ' · 双边派单实验复核',
    '',
    '**' + disposition(study, flags) + '**　' + describe[act],
    '',
    origin === 'import'
      ? '来源为手动导入的汇总计数，尚未核实外部来源。'
      : '合成演练 · ' + cases[origin] + '。' + notes[origin] + ' 结论不能外推实际业务。',
    '',
    '## 冻结口径',
    '',
    c.start +
      ' 至 ' +
      b.end +
      '（UTC+8），共 ' +
      b.units +
      ' 对。每窗 ' +
      c.segments * 10 +
      ' 分钟，前 ' +
      c.wash * 10 +
      ' 分钟对称排除。',
    '主指标为每对 B 减 A 的十分钟接单率差，等权汇总。空等占比为师傅空等分钟除以在线分钟。pp 表示百分点。',
    '登记摘要 ' + plan.digest,
    '',
    '## 数据验收',
    '',
    q.supplied +
      ' 条输入，' +
      q.valid +
      ' 条通过逐行校验，预期 ' +
      q.expected +
      ' 条。共 ' +
      q.issues.length +
      ' 个问题。',
  ];
  if (result) {
    const { primary: p, decision, proof: e, robustness: h } = result;
    lines.push(
      '',
      '## 已登记结果',
      '',
      '| 项目 | 实际 | 要求 | 结论 |',
      '|---|---:|---:|---|',
      ...decision.gates.map((g) => {
        const x = gateText(g);
        return '| ' + [x.name, x.value, x.limit, g.ok ? '通过' : '未过'].join(' | ') + ' |';
      }),
      '',
      '有效请求 ' +
        p.requests +
        '。按全部请求合并为 ' +
        fmt(p.pooled) +
        '，时段对等权为 ' +
        fmt(p.lift) +
        '。仅后者进入主决策。',
      '双侧尾部 ' + e.count + ' / ' + e.space + '。强零假设要求所有保留窗口的响应均不受排期影响。',
      e.interval.lo === null
        ? '常量效应模型在所测网格无兼容值。'
        : '常量加性效应的 ' +
            (100 - c.alpha / 10) +
            '% 兼容网格为 ' +
            fmt(e.interval.lo) +
            ' 至 ' +
            fmt(e.interval.hi) +
            '。异质或长期残留时不可据此解释平均因果效应。',
      '',
      '## 反例与探索性检查',
      '',
      ...p.zones.map((z) => '- ' + z.market + '　接单 ' + fmt(z.lift) + '，空等 ' + fmt(z.idle)),
      '',
      '去掉最有利的 ' +
        h.strongest.market +
        ' 第 ' +
        h.strongest.pair +
        ' 对后，均值 ' +
        fmt(h.drop) +
        '。此项只用于诊断，登记结果保留全部时段。',
      ...result.sensitivity.map(
        (x) =>
          '- 排除前 ' +
          x.wash * 10 +
          ' 分钟　' +
          fmt(x.lift) +
          (x.wash === c.wash ? '（已登记）' : '（探索）'),
      ),
      '',
      '复核包摘要 ' + archive.digest,
    );
  } else
    lines.push(
      '',
      ...q.issues
        .slice(0, 50)
        .map(
          (x) =>
            '- ' + (x.line ? '第 ' + x.line + ' 行　' : '') + x.key + ' ' + x.message + ' ' + x.details,
        ),
    );
  lines.push(
    '',
    '## 人工核对',
    '',
    '核对记录由导出者填写，摘要不证明核对已完成。',
    ...assumptionLabels.map((s, i) => '- [' + (flags[i] ? 'x' : ' ') + '] ' + s),
    '',
    '## 后续动作',
    '',
    '仅在前提核实且保护条件均通过后，另行审批独立试点。试点期间若错投、跨区越界或保护条件恶化，暂停候选、恢复 A，保留原始日志，并在重新登记后复验。',
    '',
    '没有自动开关或线上流量变更。',
  );
  return lines.join('\n') + '\n';
}
