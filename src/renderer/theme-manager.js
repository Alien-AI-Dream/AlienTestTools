const THEMES = {
  DEFAULT: 'deep-space',
  LIGHT: 'light',
  CYBERPUNK: 'cyberpunk',
};

const STORAGE_KEY = 'app-theme';

function loadTheme() {
  try {
    const savedTheme = localStorage.getItem(STORAGE_KEY) || THEMES.DEFAULT;
    setTheme(savedTheme);
  } catch (err) {
    console.warn('Failed to load theme from localStorage, using default:', err);
    setTheme(THEMES.DEFAULT);
  }
}

function setTheme(themeName) {
  if (!Object.values(THEMES).includes(themeName)) {
    themeName = THEMES.DEFAULT;
  }

  const apply = () => {
    document.documentElement.setAttribute('data-theme', themeName);
  };

  // 主题交叉淡化（减少动效时直接切换）
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce && typeof document.startViewTransition === 'function') {
    // 延迟到激活任务之外：Chromium 会在受信任事件的默认动作期间中止同步启动的视图过渡
    setTimeout(() => {
      const vt = document.startViewTransition(apply);
      vt.ready.catch(() => {});
      vt.finished.catch(() => {});
    }, 0);
  } else {
    apply();
  }

  try {
    localStorage.setItem(STORAGE_KEY, themeName);
  } catch (err) {
    console.warn('Failed to save theme to localStorage:', err);
  }

  // 触发自定义事件，供设置页面监听
  window.dispatchEvent(new CustomEvent('themeChanged', { detail: themeName }));
}

function getCurrentTheme() {
  return document.documentElement.getAttribute('data-theme') || THEMES.DEFAULT;
}

export default {
  THEMES,
  loadTheme,
  setTheme,
  getCurrentTheme,
};
