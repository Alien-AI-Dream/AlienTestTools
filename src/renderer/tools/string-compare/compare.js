import { stringDiff } from './string-diff.js';
import { icon } from '../../components/icons.js';

export const html = `
  <div class="tool-panel active" id="string-compare-panel">
    <div class="tool-header">
      <span class="tool-icon">${icon('type', 22)}</span>
      <div class="tool-title-wrap">
        <h2>String 对比</h2>
        <div class="tool-subtitle">字符级 · 单词级差异高亮</div>
      </div>
    </div>
    <div class="compare-container">
      <div class="compare-side">
        <h3>左侧文本</h3>
        <textarea id="str-left" placeholder="粘贴左侧文本 …"></textarea>
        <div id="str-left-highlight" class="highlight-overlay hidden"></div>
      </div>
      <div class="compare-side">
        <h3>右侧文本</h3>
        <textarea id="str-right" placeholder="粘贴右侧文本 …"></textarea>
        <div id="str-right-highlight" class="highlight-overlay hidden"></div>
      </div>
    </div>
    <div class="compare-controls">
      <button id="str-run">对比</button>
      <button id="str-reset" class="secondary">重置</button>
      <label class="mode-selector">
        <input type="radio" name="diff-mode" value="chars" checked />
        <span>字符级</span>
      </label>
      <label class="mode-selector">
        <input type="radio" name="diff-mode" value="words" />
        <span>单词级</span>
      </label>
      <label class="mode-selector">
        <input type="radio" name="diff-mode" value="wordsWithSpace" />
        <span>单词级（保留空格）</span>
      </label>
    </div>
    <div class="diff-legend">
      <div class="legend-item">
        <span class="legend-box add"></span>
        <span>新增内容</span>
      </div>
      <div class="legend-item">
        <span class="legend-box remove"></span>
        <span>删除内容</span>
      </div>
      <div class="legend-item">
        <span class="legend-box unchanged"></span>
        <span>相同内容</span>
      </div>
    </div>
    <div id="str-output" class="string-diff-output"></div>
  </div>
`;

let currentMode = 'chars';

export function mount(container) {
  const left = container.querySelector('#str-left');
  const right = container.querySelector('#str-right');
  const leftHighlight = container.querySelector('#str-left-highlight');
  const rightHighlight = container.querySelector('#str-right-highlight');
  const output = container.querySelector('#str-output');
  const runBtn = container.querySelector('#str-run');
  const resetBtn = container.querySelector('#str-reset');

  // 模式选择器
  container.querySelectorAll('input[name="diff-mode"]').forEach(radio => {
    radio.onchange = () => {
      currentMode = radio.value;
    };
  });

  // 重置按钮
  resetBtn.onclick = () => {
    left.value = '';
    right.value = '';
    output.innerHTML = '';
    leftHighlight.classList.add('hidden');
    rightHighlight.classList.add('hidden');
    leftHighlight.innerHTML = '';
    rightHighlight.innerHTML = '';
  };

  // 对比按钮
  runBtn.onclick = async () => {
    if (!left.value && !right.value) {
      renderInlineError(output, '请输入要对比的文本', '提示');
      return;
    }

    try {
      const result = await stringDiff(left.value, right.value, currentMode);
      output.innerHTML = result.html;

      // 在文本框上显示高亮
      leftHighlight.innerHTML = result.leftHighlight;
      rightHighlight.innerHTML = result.rightHighlight;
      leftHighlight.classList.remove('hidden');
      rightHighlight.classList.remove('hidden');

      // 同步滚动
      syncScroll(left, leftHighlight);
      syncScroll(right, rightHighlight);
    } catch (err) {
      renderInlineError(output, err.message, '对比失败');
    }
  };

  // 输入时隐藏高亮
  left.addEventListener('input', () => {
    leftHighlight.classList.add('hidden');
  });

  right.addEventListener('input', () => {
    rightHighlight.classList.add('hidden');
  });

  return () => {};
}

function syncScroll(textarea, overlay) {
  textarea.addEventListener('scroll', () => {
    overlay.scrollTop = textarea.scrollTop;
    overlay.scrollLeft = textarea.scrollLeft;
  });
}

function renderInlineError(target, msg, title) {
  target.innerHTML = `<div class="inline-error" role="alert"><div class="inline-error-title"></div><div class="inline-error-msg"></div></div>`;
  target.querySelector('.inline-error-title').textContent = title;
  target.querySelector('.inline-error-msg').textContent = msg;
}

export function unmount() {}

export default { html, mount, unmount };
