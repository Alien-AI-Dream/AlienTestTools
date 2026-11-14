// 共享 toast 通知：notify(type, msg, duration?)
// type: 'success' | 'error' | 'info' | 'warning'
import { icon } from './icons.js';

const ICONS = {
  success: 'check',
  error: 'alert-triangle',
  info: 'info',
  warning: 'alert-triangle',
};

const MAX_STACK = 5;

export function notify(type, msg, duration) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  while (container.children.length >= MAX_STACK) {
    container.firstElementChild.remove();
  }

  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.setAttribute('role', 'status');

  const iconWrap = document.createElement('span');
  iconWrap.className = 'toast-icon';
  iconWrap.innerHTML = icon(ICONS[type] || 'info', 16);

  const text = document.createElement('span');
  text.className = 'toast-msg';
  text.textContent = msg;

  el.append(iconWrap, text);
  container.appendChild(el);

  const ms = duration ?? (type === 'error' ? 3500 : 2000);
  setTimeout(() => {
    el.classList.add('toast-leave');
    el.addEventListener('animationend', () => el.remove(), { once: true });
    // 减少动效下 animationend 可能不触发，兜底移除
    setTimeout(() => el.remove(), 400);
  }, ms);
}

export default { notify };