import { examplePlan, synthetic, cases } from './fixtures.js';
import { normalize, register, budget, requireThat, validatePlan, scheduleCSV } from './protocol.js';
import { template, inspect } from './intake.js';
import { runStudy, memo, issueCSV, replay, disposition } from './record.js';
import { shell, button, icon, esc, help, filePanel, budgetPanel, powerPanel } from './pages.js';

const el = (id) => document.getElementById(id);
const modal = el('modal');
const state = { tab: 'brief', index: 0, noise: 450 };
let planner = null,
  timer,
  confirmAction,
  source,
  busy = false,
  revision = 0;
function toast(v) {
  clearTimeout(timer);
  el('notice').textContent = v;
  timer = setTimeout(() => (el('notice').textContent = ''), 4600);
}
function fail(e) {
  const message = e instanceof SyntaxError ? '文件 JSON 语法无效' : e.message;
  if (modal.open && el('alert')) el('alert').textContent = message;
  else toast(message);
}
function render(atTop = false) {
  el('app').innerHTML = shell(state);
  if (atTop) window.scrollTo(0, 0);
}
function endSketch() {
  if (planner) {
    planner.terminate();
    planner = null;
  }
}
function open(title, body, task = null, action = '确认替换') {
  confirmAction = task;
  modal.innerHTML = `<div class="row apart"><h2 id="dialogtitle">${esc(title)}</h2>${button('close', icon('close', 19), '', 'square', 'aria-label="关闭"')}</div>${body}<div id="alert" role="alert"></div>
 ${task ? `<div class="row separate">${button('confirm', action, '', 'filled')}${button('close', '取消')}</div>` : ''}`;
  if (!modal.open) modal.showModal();
}
function goto(tab) {
  if (tab !== 'design') endSketch();
  state.tab = tab;
  render(true);
  el('content').focus({ preventScroll: true });
}
function setPair(index) {
  state.index =
    (index + state.plan.design.markets * state.plan.design.pairs) %
    (state.plan.design.markets * state.plan.design.pairs);
  render();
}
function setStudy(plan, study, tab) {
  endSketch();
  revision++;
  let index = 0;
  if (study?.result) {
    const list = study.result.primary.pairs;
    index = list.reduce((a, r, i) => (r.idle > list[a].idle ? i : a), 0);
  }
  Object.assign(state, {
    plan,
    study,
    tab,
    index,
    draft: null,
    curve: null,
    noise: 450,
    flags: [false, false, false],
    observed: study?.archive ? inspect(plan, study.archive.observations).rows : null,
  });
  modal.close();
  render(true);
}
async function example(kind, tab = 'brief') {
  const plan = await examplePlan();
  const study = await runStudy(plan, synthetic(plan, kind), kind);
  setStudy(plan, study, study.result ? tab : 'qa');
}
async function switchCase(kind) {
  const tab = ['brief', 'qa', 'inference', 'handoff'].includes(state.tab) ? state.tab : 'brief';
  if (!state.study || state.study.origin === 'import' || state.draft || state.flags.some(Boolean)) {
    el('case').value = state.study?.origin ?? '';
    return open(
      '载入合成演练',
      `<p>切换到「${cases[kind]}」会清空当前内存中的排期、草稿、观测与人工勾选。请先下载需要保留的资料。</p>`,
      () => example(kind, tab),
    );
  }
  await example(kind, tab);
}
function formDesign() {
  const data = new FormData(el('design')),
    n = (k) => Number(data.get(k));
  const d = { code: data.get('code').trim().toUpperCase(), start: data.get('start') };
  for (const k of ['markets', 'pairs', 'segments', 'wash', 'alpha', 'gain', 'idle', 'floor', 'spill']) {
    requireThat(data.get(k) !== '' && Number.isFinite(n(k)), '请填写所有数字');
    const scale = ['gain', 'idle', 'floor', 'spill'].includes(k) ? 100 : 1;
    requireThat(Math.abs(n(k) * scale - Math.round(n(k) * scale)) < 1e-7, '请检查数字精度');
    d[k] = Math.round(n(k) * scale);
  }
  return normalize(d);
}
function resetSketch() {
  state.curve = null;
  endSketch();
  document.querySelector('[data-do="power"]').disabled = false;
  el('power').innerHTML = powerPanel(null);
}
function updateDesign() {
  resetSketch();
  try {
    state.draft = formDesign();
    el('budget').innerHTML = budgetPanel(state.draft);
  } catch (e) {
    el('budget').innerHTML = `<p class="hint error">${esc(e.message)}</p>`;
  }
}
function runPower() {
  const d = formDesign(),
    noise = document.querySelector('[name="noise"]');
  requireThat(noise.validity.valid && noise.value !== '', '请填写有效的波动参数');
  state.noise = Math.round(Number(noise.value) * 100);
  resetSketch();
  const job = new Worker(new URL('./planner.js', import.meta.url), { type: 'module' });
  planner = job;
  const b = document.querySelector('[data-do="power"]');
  b.disabled = true;
  el('power').innerHTML = '<p>正在模拟假设情景…</p>';
  const finish = (data) => {
    if (planner !== job) return;
    if (data.done) {
      el('power').textContent = '模拟 ' + data.done + ' / ' + data.total;
      return;
    }
    endSketch();
    b.disabled = false;
    if (data.error) {
      el('power').textContent = data.error;
      return;
    }
    state.curve = data.curve;
    el('power').innerHTML = powerPanel(data.curve);
  };
  job.onmessage = (e) => finish(e.data);
  job.onerror = () => finish({ error: '无法启动模拟进程，请从本地 HTTP 服务或在线页面运行。' });
  job.postMessage({ design: d, noise: state.noise });
}
function download(kind) {
  const { study, plan } = state;
  const options = {
    plan: ['json', () => plan],
    schedule: ['csv', () => scheduleCSV(plan)],
    template: ['csv', () => template(plan)],
    bundle: ['json', () => study.archive],
    csv: ['csv', () => study.archive.observations],
    memo: ['md', () => memo(study, state.flags)],
    issues: ['csv', () => issueCSV(study.quality)],
  };
  const [ext, create] = options[kind];
  const type = { json: 'application/json', csv: 'text/csv', md: 'text/markdown' }[ext];
  const content = ext === 'json' ? JSON.stringify(create(), null, 2) + '\n' : create();
  const href = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }));
  const link = document.createElement('a');
  link.href = href;
  link.download = plan.design.code + '-' + plan.digest.slice(0, 8) + '-' + kind + '.' + ext;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 5000);
}
function load(kind) {
  source = kind;
  el('reader').accept = kind === 'csv' ? '.csv' : '.json';
  el('reader').click();
}
el('reader').addEventListener('change', async (e) => {
  const f = e.target.files[0],
    kind = source,
    current = revision;
  e.target.value = '';
  if (!f) return;
  try {
    requireThat(f.size <= 1500000, '文件过大，最多 1.5 MB');
    const raw = (await f.text()).replace(/^\uFEFF/, '');
    let plan,
      study = null,
      detail;
    if (kind === 'plan') {
      plan = await validatePlan(JSON.parse(raw));
      detail = '登记摘要核验通过，等待导入实际汇总。';
    } else if (kind === 'bundle') {
      study = await replay(JSON.parse(raw));
      plan = study.plan;
      detail = '重算结果与复核包一致。人工核对项需要另行填写。';
    } else {
      plan = state.plan;
      study = await runStudy(plan, raw);
      detail = study.quality.ok
        ? '逐行验收通过。请在复核交接检查实验前提。'
        : '发现 ' + study.quality.issues.length + ' 个问题。可载入异常清单，效应计算暂停。';
    }
    requireThat(current === revision, '当前实验已变化，请重新选择文件');
    open(
      '确认载入',
      `<p>${plan.design.code}　·　${plan.digest.slice(0, 12)}</p><p>${detail}</p><p>载入将替换本页面当前的排期、草稿和结果。请先保存未导出的工作。</p>`,
      () => setStudy(plan, study, study?.result ? 'brief' : 'qa'),
    );
  } catch (error) {
    fail(error);
  }
});
async function act(key, v) {
  switch (key) {
    case 'nav':
      goto(v);
      break;
    case 'close':
      modal.close();
      break;
    case 'help':
      open('上门维修派单实验', help(state));
      break;
    case 'files':
      open('本地数据', filePanel(state));
      break;
    case 'download':
      download(v);
      break;
    case 'load':
      load(v);
      break;
    case 'confirm':
      if (confirmAction) await confirmAction();
      break;
    case 'point':
    case 'window':
      setPair(+v);
      break;
    case 'step':
      setPair(state.index + Number(v));
      break;
    case 'auditPair':
      state.index = +v;
    case 'inspect':
      goto('qa');
      el('slices').scrollIntoView({ block: 'start' });
      break;
    case 'strong': {
      const r = state.study.result.robustness.strongest;
      state.index = state.study.result.primary.pairs.findIndex(
        (x) => x.market === r.market && x.pair === r.pair,
      );
      goto('brief');
      break;
    }
    case 'resetDraft':
      endSketch();
      state.draft = null;
      state.curve = null;
      state.noise = 450;
      render();
      break;
    case 'power':
      runPower();
      break;
  }
}
async function locked(task) {
  if (busy) return;
  busy = true;
  try {
    await task();
  } catch (e) {
    fail(e);
  } finally {
    busy = false;
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (!b || b.disabled) return;
  locked(() => act(b.dataset.do, b.dataset.val));
});
document.addEventListener('keydown', (e) => {
  const b = e.target.closest('.dot');
  if (!b || !['Enter', ' '].includes(e.key)) return;
  e.preventDefault();
  setPair(+b.dataset.val);
  document.querySelector('.dot[data-val="' + state.index + '"]')?.focus();
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'case') locked(() => switchCase(e.target.value));
  if (e.target.hasAttribute('data-flag')) {
    state.flags[+e.target.dataset.flag] = e.target.checked;
    el('disposition').textContent = disposition(state.study, state.flags);
  }
});
document.addEventListener('input', (e) => {
  if (e.target.closest('#design')) updateDesign();
  if (e.target.name === 'noise') resetSketch();
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'design') return;
  e.preventDefault();
  try {
    const design = formDesign(),
      b = budget(design);
    open(
      '生成新排期',
      `<p>实验 ${esc(design.code)}，将生成 ${b.units} 对的独立随机顺序，覆盖 ${b.rows} 个时间片。</p>${!b.reachable ? '<p class="hint error">该设计无法达到当前显著性要求，仅适合排练流程。</p>' : ''}<p>会清空当前页面中的观测和结果。请先下载旧资料。登记后立刻导出 JSON 并交由独立保管，不要反复抽取排期。</p>`,
      async () => {
        const p = await register(design);
        setStudy(p, null, 'qa');
        toast('已登记新排期，请保存登记文件');
      },
      '登记并锁定排期',
    );
  } catch (error) {
    fail(error);
  }
});
try {
  await example('pressure');
} catch (e) {
  el('app').textContent =
    '启动失败。请使用支持 Web Crypto 的现代浏览器与 HTTPS 或本机回环地址。' + e.message;
}
