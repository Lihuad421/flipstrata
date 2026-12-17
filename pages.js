import { budget, pad, timeAt, schedule } from './protocol.js';
import { cases, notes } from './fixtures.js';
import {
  decisions,
  describe,
  fmt,
  percent,
  probability,
  gateText,
  unit,
  assumptionLabels,
  disposition,
} from './record.js';
import { colors, scatter, histogram, curvePlot, orderMap } from './plots.js';
const icons = {
  brief: 'M3 3h7v10H3z M14 3h7v6h-7z M3 17h7v4H3z M14 13h7v8h-7z',
  design: 'M4 5h16v16H4z M8 3v5m8-5v5M4 11h16M8 15h3m3 0h2',
  qa: 'M3 6l2 2 4-5M3 13l2 2 4-5M3 20l2 2 4-5M12 6h9M12 13h9M12 20h9',
  inference: 'M3 3v18h18M7 17v-6M12 17V6m5 11v-3',
  handoff: 'M6 3h9l4 4v14H6z M14 3v5h5M9 12h7M9 16h4',
  download: 'M4 15v5h16v-5M12 3v13m-5-5 5 5 5-5',
  next: 'M5 12h14M13 6l6 6-6 6',
  left: 'M14 5l-7 7 7 7',
  right: 'M10 5l7 7-7 7',
  check: 'M5 12l4 4L19 6',
  cross: 'M6 6l12 12M6 18L18 6',
  warning: 'M12 4l10 17H2zM12 10v4m0 3v.2',
  sliders: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z',
  close: 'M5 5l14 14M19 5L5 19',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4.4 2.65Q12 12 12 14m0 2.8v.2',
};
export const icon = (id, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[id]}"/></svg>`;
export const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );
export const button = (act, label, val = '', css = '', extra = '') =>
  `<button type="button" class="${css}" data-do="${act}" data-val="${esc(val)}" ${extra}>${label}</button>`;
const go = (to, label) => button('nav', label + ' ' + icon('next', 16), to, 'link');
const down = (what, label, css = '') => button('download', icon('download', 16) + label, what, css);
const pages = {
  brief: '决策简报',
  design: '排期登记',
  qa: '观测验收',
  inference: '效应审查',
  handoff: '复核交接',
};
const label = (text, css = '') => `<span class="tag ${css}">${text}</span>`;
const item = (title, value, note, css = '') =>
  `<div class="stat ${css}"><div>${title}</div><strong>${value}</strong><small>${note}</small></div>`;
const amt = (n) => `${n > 0 ? '+' : ''}${(n / 100).toFixed(2)}<em> pp</em>`;
const zoneBadge = (m) =>
  `<span class="zone"><i style="background:${colors[Number(m.slice(1)) - 1]}"></i>${m}</span>`;
function intro(t, s, act = '') {
  return `<div class="intro"><div><h1>${t}</h1><p>${s}</p></div>${act}</div>`;
}
function screens(s) {
  switch (s.tab) {
    case 'design':
      return design(s);
    case 'qa':
      return qa(s);
    case 'brief':
      return s.study?.result ? brief(s) : pending(s);
    case 'inference':
      return s.study?.result ? inference(s) : pending(s);
    case 'handoff':
      return s.study ? handoff(s) : pending(s);
  }
}
export function shell(s) {
  const p = s.plan,
    c = p.design,
    source = s.study?.origin ?? 'blank';
  return `<aside class="rail">
 <div class="brand"><img src="./mark.svg" alt="" width="39" height="39"><div>回差 <i>FlipStrata</i><small>双边市场实验室</small></div></div>
 <div class="railLabel">EXPERIMENT　/　01</div>
 <nav aria-label="工作区">${Object.entries(pages)
   .map(([k, v]) =>
     button(
       'nav',
       icon(k, 19) + v,
       k,
       k === s.tab ? 'current' : '',
       k === s.tab ? 'aria-current="page"' : '',
     ),
   )
   .join('')}</nav>
 <div class="railBottom"><div class="identity"><b>${c.code}</b><span>${c.markets} 个片区　${c.markets * c.pairs} 对</span><small>SHA-256　${p.digest.slice(0, 8)}</small></div>
 ${button('help', icon('help') + '方法说明', '', 'subtle')}<a href="https://github.com/Lihuad421/flipstrata" target="_blank" rel="noopener">GitHub　↗</a></div>
 </aside>
 <div class="main"><header><div class="crumb"><strong>上门维修派单</strong><span>/</span>${pages[s.tab]}</div>
 <div class="row topButtons"><label class="casePicker"><span>${source === 'blank' ? '待采集' : source === 'import' ? '已导入' : '合成案例'}</span><select id="case" aria-label="切换合成案例">
 ${source === 'blank' || source === 'import' ? '<option selected disabled>载入演练</option>' : ''}
 ${Object.entries(cases)
   .map(([k, v]) => `<option value="${k}" ${source === k ? 'selected' : ''}>${v}</option>`)
   .join('')}</select></label>
 ${button('files', icon('sliders', 17) + '数据', '', 'plain')}${button('help', icon('help', 19), '', 'mobileHelp', 'aria-label="方法说明"')}</div></header>
 <main id="content" tabindex="-1">${screens(s)}</main>
 <footer><span>${source === 'blank' ? '已登记，等待结果' : source === 'import' ? '汇总导入，来源需另行核实' : '合成演练 · 不代表真实业绩'}　/　仅在本页运行，刷新前请导出</span><a href="https://github.com/Lihuad421/flipstrata/blob/main/METHODS.md" target="_blank" rel="noopener">计算方法 ↗</a></footer></div>`;
}
function pending(s) {
  const bad = Boolean(s.study);
  return (
    intro(
      bad ? '先修复观测记录' : '排期已登记，等待观测',
      bad ? '验收未通过，暂不展示效应、区间和显著性。' : '请保存登记文件，按排期执行并导入逐时间片汇总。',
    ) +
    `<section class="card pending"><h2>${bad ? s.study.quality.issues.length + ' 个验收问题' : s.plan.design.code + ' · ' + budget(s.plan.design).rows + ' 个时间片'}</h2><p>${bad ? describe.blocked : '如需查看完整演练，请从上方合成案例切换。'}</p><div class="row">${go('qa', bad ? '检查异常' : '查看排期')}${button('files', '导入与导出', '', 'filled')}</div></section>`
  );
}
function brief(s) {
  const { primary: p, proof: f, decision: d } = s.study.result,
    c = s.plan.design;
  const test = d.gates[1],
    worst = d.gates[3];
  const title =
    d.action === 'stop'
      ? d.reasons.includes('idle')
        ? '接单率提升的代价'
        : '总盘背后的片区损失'
      : d.action === 'learn'
        ? '还需要更多证据'
        : '小流量试点待评审';
  const detail = d.reasons.includes('idle')
    ? `师傅空等占比变化为 ${fmt(p.idle)}，高于登记上限 ${fmt(c.idle)}。建议维持原派单规则。`
    : d.reasons.includes('floor')
      ? `${worst.market} 的接单率变化为 ${fmt(worst.value)}，低于片区底线 ${fmt(c.floor)}。`
      : describe[d.action];
  return (
    intro(title, detail, label(decisions[d.action], d.action)) +
    `<div class="metrics">
 ${item('10 分钟接单率', amt(p.lift), '最低增益 ' + fmt(c.gain), d.gates[0].ok ? 'good' : 'risk')}
 ${item('师傅空等占比', amt(p.idle), '最大增幅 ' + fmt(c.idle), d.gates[2].ok ? '' : 'risk')}
 ${item('双侧 p 值', probability(f.p), '阈值 ' + probability(c.alpha / 1000) + ' · ' + (test.ok ? '通过' : '未过'))}
 ${item('有效请求', unit(p.requests), p.pairs.length + ' 个随机化时段对')}
 </div>
 <div class="duo mainDuo"><section class="card scatterBox"><div class="row apart"><h2>接单与空等</h2>${go('inference', '效应审查')}</div><p>一个点代表同片区的一对相邻时段。点选查看明细。</p>
 <div class="legend">${p.zones.map((z) => zoneBadge(z.market)).join('')}<span>＋ 等权均值</span><span><i class="safe"></i>两项均达标</span></div>
 ${scatter(s.study.result, c, s.index)}
 <div class="caption">绿区只表示单对落在两项业务门槛内，正式判断按全体时段对汇总。</div></section>
 <section class="card detail" id="detail">${pairInfo(s)}</section></div>
 <section class="card"><div class="row apart"><h2>放量条件</h2>${go('handoff', '打开复核单')}</div>${gateList(d)}</section>
 <section class="card"><h2>逐区拆解</h2>${zoneTable(p, c)}</section>`
  );
}
function pairInfo(s) {
  const c = s.plan.design,
    r = s.study.result.primary.pairs[s.index];
  const bars = (arm, obj) =>
    `<div class="timeRow"><div><b class="pill ${arm}">${arm}</b><span>${obj.start.slice(5, 10)}　${obj.start.slice(11)}</span></div><div class="slices">${Array.from({ length: c.segments }, (_, i) => `<i class="${i < c.wash ? 'wash' : arm}"></i>`).join('')}</div></div>`;
  return `<div class="row apart"><h2>${zoneBadge(r.market)}　时段对 ${pad(r.pair)}</h2><div class="pairArrows">${button('step', icon('left', 16), '-1', 'square', 'aria-label="上一对"')}${button('step', icon('right', 16), '1', 'square', 'aria-label="下一对"')}</div></div>
 <p>顺序 ${r.order}　·　各窗前 ${c.wash * 10} 分钟不计入</p>
 ${[...r.order].map((k) => bars(k, r[k])).join('')}
 <table class="mini"><thead><tr><th>清洗后</th><th>A 原策略</th><th>B 候选</th></tr></thead><tbody>
 ${[
   ['接单 / 请求', (x) => x.matched + ' / ' + x.requests],
   ['接单率', (x) => percent(x.rate)],
   ['空等 / 在线', (x) => x.idle + ' / ' + x.online],
   ['空等占比', (x) => percent(x.burden)],
 ]
   .map(([a, F]) => `<tr><td>${a}</td><td>${F(r.A)}</td><td>${F(r.B)}</td></tr>`)
   .join('')}
 </tbody></table>
 <div class="diff"><span>接单 <b>${fmt(r.lift)}</b></span><span>空等 <b class="${r.idle > c.idle ? 'risk' : ''}">${fmt(r.idle)}</b></span></div>
 ${button('inspect', '核对本对时间片 ' + icon('next', 15), '', 'link small')}`;
}
function gateList(d) {
  return `<div class="gates">${d.gates
    .map((g) => {
      const x = gateText(g);
      return `<div><span>${x.name}</span><strong>${x.value}</strong><small>要求 ${x.limit}</small><span class="${g.ok ? 'good' : 'risk'}">${icon(g.ok ? 'check' : 'cross', 16)}${g.ok ? '通过' : '未过'}</span></div>`;
    })
    .join('')}</div>`;
}
function zoneTable(p, c) {
  return `<div class="hscroll"><table><thead><tr><th>片区</th><th>有效请求</th><th>接单率差</th><th>空等占比差</th><th>接单率底线</th></tr></thead><tbody>
 ${p.zones.map((z) => `<tr><td>${zoneBadge(z.market)}</td><td>${unit(z.orders)}</td><td>${fmt(z.lift)}</td><td>${fmt(z.idle)}</td><td class="${z.lift >= c.floor ? 'good' : 'risk'}">${z.lift >= c.floor ? '达标' : '跌破'}</td></tr>`).join('')}</tbody></table></div>`;
}

const field = (name, title, value, min, max, step = 1) =>
  `<label>${title}<input type="number" name="${name}" value="${esc(value)}" min="${min}" max="${max}" step="${step}" required></label>`;
export function budgetPanel(d) {
  const b = budget(d);
  return `<div class="summaryRows">
 <div>独立顺序位<strong>${b.units} 对</strong></div><div>排期可能数<strong>${unit(b.space)}</strong></div>
 <div>每区连续运行<strong>${Math.floor(b.duration / 60)} 小时 ${b.duration % 60} 分</strong></div>
 <div>清洗丢弃 / 总时间片<strong>${b.discarded} / ${b.rows}</strong></div>
 <div>结束时间<strong>${b.end.replace('T', ' ')}</strong></div><div>可达最小双侧 p<strong>${probability(b.minP)}</strong></div></div>
 <p class="hint ${b.reachable ? '' : 'error'}">${b.reachable ? '理论上可以越过显著性门槛。并列会抬高最小 p 值，实际把握度还取决于效应和波动。' : '即使所有差值同向且非零，双侧 p 值仍大于阈值。建议增加时段对。'}</p>`;
}
export function powerPanel(curve) {
  if (!curve)
    return '<p>每个增益假设重复 240 次。使用历史配对差标准差做情景推演，参数改变后需重新运行。</p>';
  return `<div class="legend"><span><i style="background:#816592"></i>检出</span><span><i style="background:#e76642"></i>检出且增益达标</span></div>${curvePlot(curve)}
 <p>左列为假设增益，最右两列为检出率及同时满足最低增益的比例。${curve.n} 对，独立正态扰动，固定情景种子。单点模拟标准误上限约 ${(curve.maxSE * 100).toFixed(1)} 个百分点。未纳入跨区与供给限制。</p>`;
}
function design(s) {
  const c = s.draft ?? s.plan.design;
  return (
    intro(
      '先决定怎么算，再看结果',
      '以下为独立草稿。登记时随机生成新排期，旧资料请先导出。',
      down('plan', '当前登记 JSON'),
    ) +
    `<div class="duo designDuo">
 <form class="card" id="design">
 <h2>排期与比较单位</h2><div class="formgrid">
 <label>实验编号<input type="text" name="code" maxlength="20" required value="${esc(c.code)}"></label>
 <label>开始时间 · UTC+8<input type="datetime-local" name="start" step="600" value="${esc(c.start)}" required></label>
 ${field('markets', '片区数', c.markets, 2, 8)}
 ${field('pairs', '每区时段对数', c.pairs, 2, 8)}
 ${field('segments', '每窗切片数 · 每片 10 分钟', c.segments, 3, 8)}
 ${field('wash', '每窗排除的起始切片数', c.wash, 0, 6)}</div>
 <p>同区相邻两窗随机分为 AB 或 BA，每对独立抽签。即便跨对边界策略相同，仍排除相同长度。最多 32 对，每窗至少保留两片。</p>
 <h2 class="separate">登记门槛</h2><div class="formgrid">
 ${field('gain', '最低接单率增益 · pp', c.gain / 100, 0.01, 30, 0.01)}
 ${field('idle', '空等占比最大增幅 · pp', c.idle / 100, 0, 20, 0.01)}
 ${field('floor', '最低单区接单率变化 · pp', c.floor / 100, -30, 0, 0.01)}
 ${field('spill', '每窗最高跨区接单占比 · %', c.spill / 100, 0, 30, 0.01)}
 <label>双侧检验阈值<select name="alpha">${[10, 50, 100].map((x) => `<option value="${x}" ${c.alpha === x ? 'selected' : ''}>${x / 10}%</option>`).join('')}</select></label>
 </div><div class="row separate"><button type="submit" class="filled">确认新登记 ${icon('next')}</button>${button('resetDraft', '还原草稿', '', 'plain')}</div>
 <p>新登记会清空工作区已有观测。程序只保存内存状态，不会改写下载到本地的文件。</p>
 </form><div class="stack"><section class="card"><h2>草稿预算</h2><div id="budget">${budgetPanel(c)}</div></section>
 <section class="card"><h2>检出能力预演</h2><p>仅用于规划。请使用试验前的波动估计，勿根据当前显著性倒推排期。</p>
 <div class="row powerForm">${field('noise', '配对差标准差 · pp', s.noise / 100, 0.1, 35, 0.01)}${button('power', '模拟 240 次', '', 'plain')}</div>
 <div id="power">${powerPanel(s.curve)}</div></section></div></div>`
  );
}
export function sliceTable(s) {
  const c = s.plan.design,
    j = s.index * c.segments * 2;
  const entries = schedule(s.plan).slice(j, j + 2 * c.segments),
    first = entries[0],
    data = s.observed;
  return `<div class="row apart"><h3>${first.market}　第 ${first.pair} 对</h3>${s.study?.result ? go('brief', '回看接单与空等') : ''}</div>
 <div class="hscroll"><table><thead><tr><th>时间 · UTC+8</th><th>排期</th><th>口径</th>${data ? '<th>实投</th><th>接单 / 请求</th><th>空等 / 在线分钟</th><th>跨区接单</th>' : ''}</tr></thead>
 <tbody>${entries
   .map((r, i) => {
     const x = data?.[i + j];
     return `<tr class="${r.use ? '' : 'muted'}"><td>${r.start.replace('T', ' ')}</td><td><b class="pill ${r.arm}">${r.arm}</b></td><td>${r.use ? '计入' : '清洗'}</td>
 ${x ? `<td>${x.observed}</td><td>${x.matched} / ${x.requests}</td><td>${x.idle_min} / ${x.supply_min}</td><td>${x.cross_matches}</td>` : ''}</tr>`;
   })
   .join('')}</tbody></table></div>`;
}
function qa(s) {
  const q = s.study?.quality,
    c = s.plan.design;
  return (
    intro(
      '每一片都要对上',
      '排期与观测按片区、时段对、窗口和切片核对。错投与清洗区遗漏也会阻断计算。',
      button('load', '导入观测 CSV', 'csv', 'filled'),
    ) +
    `<section class="card"><div class="row apart"><h2>${q ? (q.ok ? '验收通过' : '暂停计算') : '等待导入'}</h2><div class="row">${q && !q.ok ? down('issues', '异常清单') : ''}${down('template', '空白模板')}${down('schedule', '排期 CSV')}</div></div>
 ${q ? `<div class="metrics inside">${item('收到记录', unit(q.supplied), '预期 ' + q.expected)}${item('通过行校验', unit(q.valid), '含清洗切片')}${item('问题数', q.issues.length, '可多于错误行数', q.ok ? 'good' : 'risk')}${item('单窗最高跨区占比', q.valid === q.expected && q.supplied === q.expected ? percent(q.peakSpill) : '—', '上限 ' + percent(c.spill))}</div>` : '<p>保存排期，不改动预填的时间与方案摘要。按实际执行填入策略和五个非负整数。禁止填入客户或师傅信息。</p>'}
 ${
   q && !q.ok
     ? `<p class="hint error">${describe.blocked} 页面最多展示 40 条。</p><div class="hscroll"><table><thead><tr><th>CSV 行号</th><th>片区 / 对 / 窗 / 片</th><th>问题</th><th>参考</th></tr></thead><tbody>${q.issues
         .slice(0, 40)
         .map(
           (x) =>
             `<tr><td>${x.line ?? '—'}</td><td>${x.key || '—'}</td><td>${x.message}</td><td>${x.details || '—'}</td></tr>`,
         )
         .join('')}</tbody></table></div>`
     : ''
 }</section>
 <section class="card"><div class="row apart"><h2>交替排期表</h2>${down('plan', '登记 JSON')}</div>
 <p>同一片区一次仅用一套策略。A 为原派单，B 为候选派单。点选色块查看逐片记录。</p>
 ${orderMap(s.plan, s.index)}
 <div id="slices">${sliceTable(s)}</div></section>`
  );
}

function inference(s) {
  const { proof: e, primary: p, robustness: h, sensitivity: w, parts: d } = s.study.result;
  const c = s.plan.design,
    lo = e.interval.lo,
    hi = e.interval.hi;
  const flip = p.pooled * p.lift < 0;
  const frontier =
    h.toBreak === null
      ? '即使只留最弱一对仍达到业务线。'
      : h.toBreak === 0
        ? '当前已低于业务线。'
        : '至少删去最有利的 ' + h.toBreak + ' 对，均值才会低于业务线。';
  return (
    intro(
      '结论经得起哪些变化？',
      '主结果按登记口径计算。下面同时提供排期分布、权重拆解和探索性压力测试。',
      down('bundle', '复核包 JSON'),
    ) +
    `<div class="duo mainDuo"><section class="card"><h2>所有排期下的差值分布</h2>
 <p>若每个保留窗口的接单率都不受排期影响，翻转每一对的策略次序，重算同一统计量。</p>
 ${histogram(e)}<div class="caption">实线为观测差，虚线为对称端点。柱色按组中值标记，精确尾数直接按原值计算，含并列。</div>
 </section><section class="card summary"><h2>双侧随机化检验</h2>
 <div class="bigNumber">${probability(e.p)}</div><p>${unit(e.count)} / ${unit(e.space)} 种排期至少同样极端。</p>
 <div class="separate"><h3>${100 - c.alpha / 10}% 常量效应兼容区间</h3><strong>${lo === null ? '网格内无兼容值' : fmt(lo) + ' 至 ' + fmt(hi)}</strong>
 <p>假定所有保留窗口有同样的百分点变化，按 0.01 pp 网格反演。若策略效应异质或仍有跨窗残留，不应把它解释为平均效应区间。</p></div>
 </section></div>
 <section class="card"><div class="row apart"><h2>两种汇总，差距从哪里来</h2>${label(flip ? '方向相反' : '方向未反转', flip ? 'stop' : '')}</div>
 <div class="metrics inside">
 ${item('按时段对等权', amt(p.lift), '登记主口径')}
 ${item('按订单量加权的差异项', amt(d.volume), '时段规模不同')}
 ${item('组内请求构成变化项', amt(d.mix), '两组的需求份额不同')}
 ${item('合并全部请求', amt(p.pooled), '描述性指标')}
 </div><p>前三项用未截断值相加，再计入舍入调整 ${fmt(d.rounding, 4)} 得到合并值。分解是算术对账，不能证明需求份额变化由策略造成。</p></section>
 <div class="duo"><section class="card"><h2>去掉最有利的时段</h2>
 <div class="bigNumber">${fmt(h.drop)}</div>
 <p>剔除 ${h.strongest.market} 第 ${h.strongest.pair} 对后的接单增益。共 ${h.positive} / ${p.pairs.length} 对为正。${frontier}</p>
 <div class="hint">只用于识别结果是否依赖单个时段。不会删除任何观测或替换已登记的检验。</div>
 ${button('strong', '查看最有利的一对 ' + icon('next', 15), '', 'link')}</section>
 <section class="card"><h2>起始清洗长度</h2><p>不分策略次序，每个窗口对称排除。只给出探索性变化，不重选主口径。</p>
 <div class="hscroll"><table><thead><tr><th>排除</th><th>有效请求</th><th>接单差</th><th>空等差</th></tr></thead><tbody>${w.map((r) => `<tr class="${r.wash === c.wash ? 'registered' : ''}"><td>${r.wash * 10} 分${r.wash === c.wash ? ' · 登记' : ''}</td><td>${r.requests === null ? '—' : unit(r.requests)}</td><td>${fmt(r.lift)}</td><td>${fmt(r.idle)}</td></tr>`).join('')}</tbody></table></div></section></div>
 <section class="card"><h2>配对明细</h2><div class="hscroll"><table><thead><tr><th>片区 / 对</th><th>顺序</th><th>A 接单率</th><th>B 接单率</th><th>接单差</th><th>空等差</th><th>复核</th></tr></thead><tbody>
 ${p.pairs.map((r, i) => `<tr><td>${zoneBadge(r.market)}　${pad(r.pair)}</td><td>${r.order}</td><td>${percent(r.A.rate)}</td><td>${percent(r.B.rate)}</td><td>${fmt(r.lift)}</td><td>${fmt(r.idle)}</td><td>${button('auditPair', '时间片 ↗', i, 'link')}</td></tr>`).join('')}</tbody></table></div></section>`
  );
}
function handoff(s) {
  const a = s.study.result?.decision.action ?? 'blocked';
  return (
    intro(
      '复核与交接',
      '交接单记录规则、反例和待确认项。复核包供另一位同事离线重算。',
      down('memo', '下载决策单 · MD', 'filled'),
    ) +
    `<section class="card"><div class="row apart"><h2 id="disposition">${disposition(s.study, s.flags)}</h2>${label(s.study.origin === 'import' ? '手动导入' : '合成案例')}</div>
 <p>${describe[a]}</p>${s.study.result ? gateList(s.study.result.decision) : go('qa', '查看异常')}</section>
 <div class="duo"><section class="card"><h2>发布前人工核实</h2><p>核实完成才勾选。合成案例只供排练，勾选不代表外部签字，也不会改变统计结果。</p>
 ${assumptionLabels.map((x, i) => `<label class="check"><input type="checkbox" data-flag="${i}" ${s.flags[i] ? 'checked' : ''}><span>${x}</span></label>`).join('')}
 <h3 class="separate">回退约定</h3><p>若后续独立试点错投、跨区超限或供给方保护条件恶化，暂停扩大范围，恢复 A，保留日志。工作台不会操作实际流量。</p>
 </section><section class="card"><h2>可复算档案</h2><p>登记摘要</p><code>${s.plan.digest}</code>
 ${s.study.archive ? `<p>观测与结果摘要</p><code>${s.study.archive.digest}</code><div class="row separate">${down('bundle', '下载复核包', 'filled')}${button('load', '重算复核包', 'bundle')}</div>` : down('issues', '错误行清单')}
 <p>摘要用于查错，不能证明登记时间或数据来源。复核包包含合格的逐片汇总。人工勾选仅写入决策单。</p></section></div>`
  );
}
export function filePanel(s) {
  return `<h3>保存当前工作</h3><div class="fileGrid">${down('plan', '登记方案 JSON')}${down('schedule', '执行排期 CSV')}${down('template', '观测模板 CSV')}${s.study ? down('memo', '复核决策单') : ''}${s.study?.archive ? down('csv', '已验收观测 CSV') + down('bundle', '复核包 JSON') : s.study ? down('issues', '异常行 CSV') : ''}</div>
 <h3>导入与复算</h3><div class="fileGrid">${button('load', '导入登记方案', 'plan')}${button('load', '导入观测 CSV', 'csv')}${button('load', '重算复核包', 'bundle')}</div>
 <p>先载入对应登记，再导入逐片汇总。观测文件使用空白模板填写实际策略 A 或 B，以及请求、十分钟内接单、在线分钟、空等分钟、跨区接单 5 个非负整数。不要填任何个人信息。</p>
 <p>文件只在当前页面解析。导入替换前会显示摘要供确认，刷新后需重新载入。</p>`;
}
export function help(s) {
  const sample = notes[s.study?.origin];
  return `${sample ? `<p class="hint">${sample}</p>` : ''}<h3>为什么按片区轮换？</h3>
 <p>同一批师傅会接多位顾客的单。一个片区在同一时间窗只用一个策略，以相邻的 A、B 窗口为一对，随机决定先后顺序。A 原策略按距离派单，B 扩大师傅候选池。</p>
 <h3>如何读一对时段？</h3><p>接单率为十分钟内接单的请求数除以全部合格请求，按发起时刻归属。空等占比为在线但无任务分钟除以在线分钟。每窗先合并计数，再算 B 减 A，以百分点 pp 表达。每对权重相等。</p>
 <h3>演练路线</h3><p>从简报点一个异常点，核对其时间片。到效应审查查看全部排期的尾部计数，再切换「总盘与典型时段反向」检查权重。新实验先到排期登记生成方案，导出模板，最后导入汇总。</p>
 <p>演示以合成数据构造。跨区比例、清洗长度与执行日志都需要线下核实。</p>
 <a href="https://github.com/Lihuad421/flipstrata/blob/main/METHODS.md" target="_blank" rel="noopener">阅读方法与限制 ↗</a>`;
}
