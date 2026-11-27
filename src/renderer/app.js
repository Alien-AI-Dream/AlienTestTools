// Debug: check if alienAPI is available
console.log('=== Renderer startup ===');
console.log('window.alienAPI:', window.alienAPI);
console.log('keys:', window.alienAPI ? Object.keys(window.alienAPI) : 'undefined');

import ThemeManager from './theme-manager.js';
import { notify } from './components/toast.js';
import { revealChildren, prefersReducedMotion, delay } from './components/motion.js';

if (!window.alienAPI) {
  console.error('FATAL: window.alienAPI is undefined! Preload script did not run.');
  const banner = document.createElement('div');
  banner.className = 'fatal-banner';
  banner.textContent = 'FATAL: window.alienAPI is undefined! Preload script did not run.';
  document.body.prepend(banner);
  notify('error', 'Preload 脚本未运行，部分功能不可用');
}

const tools = {
  'json-formatter': () => import('./tools/json-formatter/formatter.js'),
  'json-compare': () => import('./tools/json-compare/compare.js'),
  'string-compare': () => import('./tools/string-compare/compare.js'),
  'code-compare': () => import('./tools/code-compare/compare.js'),
  'request': () => import('./tools/request/request.js'),
  'fiddler': () => import('./tools/fiddler/fiddler.js'),
  'record-test': () => import('./tools/record-test/record-test.js'),
  'settings': () => import('./tools/settings/settings.js'),
};

const SKELETON = `
  <div class="tool-skeleton" aria-hidden="true">
    <div class="skeleton sk-header"></div>
    <div class="skeleton sk-line"></div>
    <div class="sk-panes">
      <div class="skeleton sk-pane"></div>
      <div class="skeleton sk-pane"></div>
    </div>
  </div>`;

const sidebar = document.getElementById('tool-list');
const content = document.getElementById('content');
let currentTool = null;
let currentCleanup = null;
let loadGen = 0;
const moduleCache = new Set();

function setActiveNav(name) {
  sidebar.querySelectorAll('li[data-tool]').forEach(li => {
    const active = li.dataset.tool === name;
    li.classList.toggle('active', active);
    if (active) li.setAttribute('aria-current', 'true');
    else li.removeAttribute('aria-current');
  });
}

async function activateTool(name) {
  const gen = ++loadGen;

  // Cleanup previous
  if (currentCleanup) { currentCleanup(); currentCleanup = null; }

  setActiveNav(name);

  // 淡出旧视图（减少动效时跳过）
  if (!prefersReducedMotion() && content.firstElementChild && !content.querySelector('.tool-skeleton')) {
    content.classList.add('view-leave');
    await delay(120);
    if (gen !== loadGen) return;
  }
  content.classList.remove('view-leave');
  content.innerHTML = moduleCache.has(name) ? '' : SKELETON;

  try {
    const module = await tools[name]();
    if (gen !== loadGen) return;
    moduleCache.add(name);
    const tool = module.default || module;
    const { mount } = tool;
    content.innerHTML = tool.html ?? '';
    currentCleanup = mount(content);
    currentTool = name;
    revealChildren(content);
  } catch (err) {
    if (gen !== loadGen) return;
    console.error(err);
    content.innerHTML = `
      <div class="inline-error" role="alert">
        <div class="inline-error-title">加载工具失败</div>
        <div class="inline-error-msg"></div>
      </div>`;
    content.querySelector('.inline-error-msg').textContent = err.message;
    notify('error', `加载工具失败: ${err.message}`);
  }
}

sidebar.addEventListener('click', (e) => {
  const li = e.target.closest('li[data-tool]');
  if (!li) return;
  const name = li.dataset.tool;
  if (name && name !== currentTool) activateTool(name);
});

// 键盘可达性：Enter / Space 激活导航项
sidebar.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const li = e.target.closest('li[data-tool]');
  if (!li) return;
  e.preventDefault();
  const name = li.dataset.tool;
  if (name && name !== currentTool) activateTool(name);
});

// Keyboard shortcut: Ctrl+1..8
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key === '1') activateTool('json-formatter');
  if (e.ctrlKey && e.key === '2') activateTool('json-compare');
  if (e.ctrlKey && e.key === '3') activateTool('string-compare');
  if (e.ctrlKey && e.key === '4') activateTool('code-compare');
  if (e.ctrlKey && e.key === '5') activateTool('request');
  if (e.ctrlKey && e.key === '6') activateTool('fiddler');
  if (e.ctrlKey && e.key === '7') activateTool('record-test');
  if (e.ctrlKey && e.key === '8') activateTool('settings');
});

// Boot - 先加载主题，再激活工具
ThemeManager.loadTheme();
activateTool('json-formatter');