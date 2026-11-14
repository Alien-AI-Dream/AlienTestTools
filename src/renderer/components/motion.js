// 动效辅助：工具挂载错峰浮现 + 减少动效检测
export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 只作用于工具根节点的直接子级（面板级），避免列表轮询重渲染反复触发动画
export function revealChildren(container) {
  if (prefersReducedMotion()) return;
  const root = container.firstElementChild;
  if (!root) return;
  const kids = Array.from(root.children).slice(0, 8);
  kids.forEach((el, i) => {
    el.style.setProperty('--i', String(i));
    el.classList.add('reveal-item');
  });
}