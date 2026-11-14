import { textDiff } from './text-diff.js';
import { treeDiff } from './tree-diff.js';
import { icon } from '../../components/icons.js';

export const html = `
  <div class="tool-panel active" id="json-compare-panel">
    <div class="tool-header">
      <span class="tool-icon">${icon('git-compare', 22)}</span>
      <div class="tool-title-wrap">
        <h2>JSON 对比</h2>
        <div class="tool-subtitle">文本差异 · 结构差异</div>
      </div>
    </div>
    <div class="compare-container">
      <div class="compare-side">
        <h3>左侧 JSON</h3>
        <textarea id="cmp-left" placeholder="粘贴左侧 JSON …"></textarea>
      </div>
      <div class="compare-side">
        <h3>右侧 JSON</h3>
        <textarea id="cmp-right" placeholder="粘贴右侧 JSON …"></textarea>
      </div>
    </div>
    <div>
      <button id="cmp-run">对比</button>
    </div>
    <div class="tabs">
      <div class="tab active" data-tab="text">文本差异</div>
      <div class="tab" data-tab="tree">结构差异</div>
    </div>
    <div id="cmp-output"></div>
  </div>
`;

let currentTab = 'text';

export function mount(container) {
  const left = container.querySelector('#cmp-left');
  const right = container.querySelector('#cmp-right');
  const output = container.querySelector('#cmp-output');

  container.querySelector('#cmp-run').onclick = async () => {
    try {
      if (currentTab === 'text') {
        output.innerHTML = await textDiff(left.value, right.value);
      } else {
        output.innerHTML = await treeDiff(left.value, right.value);
      }
    } catch (err) {
      output.innerHTML = `<div class="inline-error" role="alert"><div class="inline-error-title">对比失败</div><div class="inline-error-msg"></div></div>`;
      output.querySelector('.inline-error-msg').textContent = err.message;
    }
  };

  container.querySelectorAll('.tab').forEach(tab => {
    tab.onclick = () => {
      container.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentTab = tab.dataset.tab;
      // Re-run
      container.querySelector('#cmp-run').click();
    };
  });

  return () => {};
}

export function unmount() {}

export default { html, mount, unmount };
