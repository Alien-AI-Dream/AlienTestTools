import { icon } from '../../components/icons.js';
import { notify } from '../../components/toast.js';
import { prefersReducedMotion } from '../../components/motion.js';
import { renderSplit, renderUnified, renderStats, renderIdentical, changeGroups } from './diff-view.js';

export const html = `
  <div class="tool-panel active" id="code-compare-panel">
    <div class="tool-header">
      <span class="tool-icon">${icon('code', 22)}</span>
      <div class="tool-title-wrap">
        <h2>Code 对比</h2>
        <div class="tool-subtitle">行级差异 · 逐行标注 新增 / 删除 / 修改</div>
      </div>
    </div>
    <div class="compare-container">
      <div class="compare-side">
        <div class="code-input-head">
          <h3>原始代码</h3>
          <button class="secondary btn-sm" id="code-import-left">导入文件</button>
          <input type="file" id="code-file-left" hidden />
        </div>
        <textarea id="code-left" placeholder="粘贴原始代码，或将文件拖到这里 …" spellcheck="false"></textarea>
      </div>
      <div class="compare-side">
        <div class="code-input-head">
          <h3>修改后代码</h3>
          <button class="secondary btn-sm" id="code-import-right">导入文件</button>
          <input type="file" id="code-file-right" hidden />
        </div>
        <textarea id="code-right" placeholder="粘贴修改后代码，或将文件拖到这里 …" spellcheck="false"></textarea>
      </div>
    </div>
    <div class="compare-controls code-controls">
      <button id="code-run">对比</button>
      <button id="code-swap" class="secondary">交换左右</button>
      <button id="code-sample" class="secondary">示例</button>
      <button id="code-clear" class="secondary">清空</button>
      <label class="mode-selector">
        <input type="checkbox" id="code-ignore-ws" />
        <span>忽略首尾空白</span>
      </label>
    </div>
    <div id="code-empty" class="empty-state code-empty">
      ${icon('code', 32)}
      <div>输入或导入两侧代码，点击「对比」查看逐行差异标注</div>
    </div>
    <div id="code-result" class="code-result hidden">
      <div class="diff-stats" id="code-stats"></div>
      <div class="code-result-bar">
        <div class="tabs" id="code-view-tabs">
          <div class="tab active" data-view="split">双栏对齐</div>
          <div class="tab" data-view="unified">统一视图</div>
        </div>
        <div class="code-diff-nav">
          <button class="secondary btn-sm" id="code-prev">‹ 上一处</button>
          <span id="code-nav-count">0 / 0</span>
          <button class="secondary btn-sm" id="code-next">下一处 ›</button>
        </div>
      </div>
      <div class="diff-legend code-legend">
        <div class="legend-item"><span class="legend-box add"></span><span>新增行</span></div>
        <div class="legend-item"><span class="legend-box remove"></span><span>删除行</span></div>
        <div class="legend-item"><span class="legend-box mod"></span><span>修改行</span></div>
        <div class="legend-item"><span class="legend-box unchanged"></span><span>相同行</span></div>
        <span class="legend-hint">修改行内高亮：红 = 原词，绿 = 新词</span>
      </div>
      <div id="code-output"></div>
    </div>
  </div>
`;

const SAMPLE_LEFT = [
  '// 用户服务 v1',
  'const MAX_RETRY = 3;',
  'const DEBUG = false;',
  '',
  'function fetchUser(id) {',
  "  const url = '/api/users/' + id;",
  '  return http.get(url).then(res => res.data);',
  '}',
  '',
  'function formatName(user) {',
  "  return user.firstName + ' ' + user.lastName;",
  '}',
  '',
  'module.exports = { fetchUser, formatName };',
].join('\n');

const SAMPLE_RIGHT = [
  '// 用户服务 v2',
  'const MAX_RETRY = 5;',
  '',
  'function fetchUser(id) {',
  '  const url = `/api/v2/users/${id}`;',
  '  const timeout = 3000;',
  '  return http.get(url, { timeout }).then(res => res.data);',
  '}',
  '',
  'function formatName(user) {',
  '  return `${user.firstName} ${user.lastName}`;',
  '}',
  '',
  'module.exports = { fetchUser, formatName };',
].join('\n');

export function mount(container) {
  const $ = sel => container.querySelector(sel);
  const left = $('#code-left');
  const right = $('#code-right');
  const runBtn = $('#code-run');
  const result = $('#code-result');
  const empty = $('#code-empty');
  const statsEl = $('#code-stats');
  const output = $('#code-output');
  const prevBtn = $('#code-prev');
  const nextBtn = $('#code-next');
  const navCount = $('#code-nav-count');
  const wsCheckbox = $('#code-ignore-ws');

  let last = null;
  let view = 'split';
  let groups = [];
  let navIdx = -1;

  function setResultVisible(visible) {
    result.classList.toggle('hidden', !visible);
    empty.classList.toggle('hidden', visible);
  }

  function updateNav() {
    navCount.textContent = `${navIdx + 1} / ${groups.length}`;
    prevBtn.disabled = groups.length === 0;
    nextBtn.disabled = groups.length === 0;
  }

  function bindScrollSync() {
    const bodies = output.querySelectorAll('.code-pane-body');
    if (bodies.length !== 2) return;
    const [a, b] = bodies;
    let driver = null;
    let idleTimer = 0;
    const sync = (src, dst) => {
      // 忽略被镜像方的回声事件：回声写回 scrollTop 会取消 src 正在进行的平滑滚动
      if (driver && driver !== src) return;
      driver = src;
      dst.scrollTop = src.scrollTop;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { driver = null; }, 150);
    };
    a.addEventListener('scroll', () => sync(a, b));
    b.addEventListener('scroll', () => sync(b, a));
  }

  function render() {
    if (!last) return;
    const { rows, stats } = last;
    statsEl.innerHTML = renderStats(stats);
    const grouped = changeGroups(rows);
    groups = grouped.groups;
    navIdx = -1;

    if (stats.added + stats.removed + stats.modified === 0) {
      output.innerHTML = renderIdentical();
    } else {
      output.innerHTML = view === 'split'
        ? renderSplit(rows, stats, grouped.rowGroup)
        : renderUnified(rows, grouped.rowGroup);
      bindScrollSync();
    }
    updateNav();
  }

  function renderError(title, msg) {
    last = null;
    groups = [];
    navIdx = -1;
    setResultVisible(true);
    statsEl.innerHTML = '';
    output.innerHTML = '<div class="inline-error" role="alert"><div class="inline-error-title"></div><div class="inline-error-msg"></div></div>';
    output.querySelector('.inline-error-title').textContent = title;
    output.querySelector('.inline-error-msg').textContent = msg;
    updateNav();
  }

  async function run() {
    if (!left.value && !right.value) {
      renderError('提示', '请输入要对比的代码');
      return;
    }
    if (!window.alienAPI || !window.alienAPI.codeDiff) {
      renderError('对比失败', 'codeDiff API 不可用（preload 未加载）');
      return;
    }
    runBtn.classList.add('is-loading');
    try {
      const res = await window.alienAPI.codeDiff(left.value, right.value, {
        ignoreWhitespace: wsCheckbox.checked,
      });
      if (!res || res.success === false) {
        throw new Error((res && res.error) || '对比失败');
      }
      last = { rows: res.rows, stats: res.stats };
      setResultVisible(true);
      render();
    } catch (err) {
      renderError('对比失败', err.message);
    } finally {
      runBtn.classList.remove('is-loading');
    }
  }

  function gotoChange(idx) {
    if (!groups.length) return;
    navIdx = ((idx % groups.length) + groups.length) % groups.length;
    const targets = [...output.querySelectorAll(`[data-change="${navIdx}"]`)];
    const first = targets[0];
    if (first) {
      const body = first.closest('.code-pane-body');
      if (body) {
        // 面板内用瞬时滚动：平滑动画会被同步镜像/水平滚动打断，导致定位失效
        const top = Math.max(0, first.offsetTop - body.clientHeight / 2 + 10);
        body.scrollTo({ top, behavior: 'auto' });
        // 结果面板本身在视口外时，页面级滚动把它带进来
        const rect = body.getBoundingClientRect();
        if (rect.top < 0 || rect.bottom > window.innerHeight) {
          body.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        }
        // 长行：水平滚动到该行第一个改动词
        const seen = new Set();
        targets.forEach(t => {
          const b = t.closest('.code-pane-body');
          if (!b || seen.has(b)) return;
          seen.add(b);
          const mark = t.querySelector('.code-seg');
          if (!mark) return;
          const mr = mark.getBoundingClientRect();
          const br = b.getBoundingClientRect();
          if (mr.left < br.left || mr.right > br.right) {
            b.scrollLeft = Math.max(0, b.scrollLeft + (mr.left - br.left) - b.clientWidth / 2);
          }
        });
      }
      targets.forEach(el => {
        el.classList.remove('flash');
        void el.offsetWidth;
        el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 1400);
      });
    }
    updateNav();
  }

  function readFile(file, textarea) {
    const reader = new FileReader();
    reader.onload = () => {
      textarea.value = String(reader.result);
      notify('success', `已导入 ${file.name}`);
    };
    reader.onerror = () => notify('error', `读取文件失败: ${file.name}`);
    reader.readAsText(file);
  }

  function wireImport(btnSel, inputSel, textarea) {
    const btn = $(btnSel);
    const input = $(inputSel);
    btn.onclick = () => input.click();
    input.onchange = () => {
      const file = input.files[0];
      if (file) readFile(file, textarea);
      input.value = '';
    };
    textarea.addEventListener('dragover', (e) => {
      e.preventDefault();
      textarea.classList.add('drag-over');
    });
    textarea.addEventListener('dragleave', () => textarea.classList.remove('drag-over'));
    textarea.addEventListener('drop', (e) => {
      e.preventDefault();
      textarea.classList.remove('drag-over');
      const file = e.dataTransfer.files[0];
      if (file) readFile(file, textarea);
    });
  }

  wireImport('#code-import-left', '#code-file-left', left);
  wireImport('#code-import-right', '#code-file-right', right);

  runBtn.onclick = run;
  prevBtn.onclick = () => gotoChange(navIdx < 0 ? groups.length - 1 : navIdx - 1);
  nextBtn.onclick = () => gotoChange(navIdx + 1);

  $('#code-swap').onclick = () => {
    const tmp = left.value;
    left.value = right.value;
    right.value = tmp;
    if (last) run();
  };

  $('#code-sample').onclick = () => {
    left.value = SAMPLE_LEFT;
    right.value = SAMPLE_RIGHT;
    run();
  };

  $('#code-clear').onclick = () => {
    left.value = '';
    right.value = '';
    last = null;
    groups = [];
    navIdx = -1;
    statsEl.innerHTML = '';
    output.innerHTML = '';
    setResultVisible(false);
  };

  wsCheckbox.onchange = () => {
    if (last) run();
  };

  container.querySelectorAll('#code-view-tabs .tab').forEach(tab => {
    tab.onclick = () => {
      container.querySelectorAll('#code-view-tabs .tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      view = tab.dataset.view;
      render();
    };
  });

  return () => {};
}

export function unmount() {}

export default { html, mount, unmount };