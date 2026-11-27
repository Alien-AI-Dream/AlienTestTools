import ThemeManager from '../../theme-manager.js';
import { icon, logoMark } from '../../components/icons.js';

function themeCard(value, iconName, name, badge, desc) {
  return `
    <label class="theme-option">
      <input type="radio" name="theme" value="${value}" />
      <div class="theme-preview" data-theme="${value}">
        <div class="preview-header">
          <span class="theme-name">${icon(iconName, 16)} ${name}</span>
          ${badge ? `<span class="theme-badge">${badge}</span>` : ''}
        </div>
        <span class="theme-desc">${desc}</span>
        <div class="preview-mock" aria-hidden="true">
          <div class="mock-rail">
            <span class="mock-logo"></span>
            <span class="mock-nav active"></span>
            <span class="mock-nav"></span>
            <span class="mock-nav"></span>
          </div>
          <div class="mock-main">
            <span class="mock-line w60"></span>
            <span class="mock-line w40"></span>
            <div class="mock-row">
              <span class="mock-btn"></span>
              <span class="mock-dot ok"></span>
              <span class="mock-dot warn"></span>
              <span class="mock-dot err"></span>
            </div>
            <span class="mock-data">status: 200 · 42ms</span>
          </div>
        </div>
      </div>
    </label>`;
}

export default {
  html: `
    <div class="settings-tool">
      <div class="tool-header">
        <span class="tool-icon">${icon('settings', 22)}</span>
        <div class="tool-title-wrap">
          <h2>设置</h2>
          <div class="tool-subtitle">主题 · 关于</div>
        </div>
      </div>

      <div class="setting-section">
        <h3>${icon('sun', 16)} 主题</h3>
        <p class="section-desc">选择您喜欢的界面主题，更改会立即生效并自动保存</p>

        <div class="theme-selector">
          ${themeCard('deep-space', 'moon', '深空控制台', '默认', '深空黑 · 电光青 · 任务控制台氛围')}
          ${themeCard('light', 'sun', '精修浅色', '', '暖白纸感 · 深青强调 · 日间长时间使用')}
          ${themeCard('cyberpunk', 'zap', 'Cyberpunk', '', '纯黑霓虹 · 青紫橙光晕')}
        </div>
      </div>

      <div class="setting-section">
        <h3>${icon('info', 16)} 关于</h3>
        <div class="about-block">
          ${logoMark(40)}
          <div class="about-text">
            <strong>AlienTestTools</strong>
            <span class="pill">v0.2.0</span>
            <span class="pill offline">离线运行 · OFFLINE</span><br>
            离线桌面测试工具包 · Windows / macOS<br>
            <span class="about-muted">Powered by Alien</span>
          </div>
        </div>
      </div>
    </div>
  `,

  mount(container) {
    // 加载当前主题并选中对应 radio
    const currentTheme = ThemeManager.getCurrentTheme();
    const themeRadios = container.querySelectorAll('input[name="theme"]');

    themeRadios.forEach(radio => {
      if (radio.value === currentTheme) {
        radio.checked = true;
      }

      // 监听切换事件
      radio.addEventListener('change', (e) => {
        if (e.target.checked) {
          ThemeManager.setTheme(e.target.value);
        }
      });
    });

    // 监听主题变化事件（其他地方也可能切换主题）
    const handleThemeChange = (e) => {
      const newTheme = e.detail;
      themeRadios.forEach(radio => {
        radio.checked = (radio.value === newTheme);
      });
    };

    window.addEventListener('themeChanged', handleThemeChange);

    // 返回 cleanup 函数
    return () => {
      window.removeEventListener('themeChanged', handleThemeChange);
    };
  },
};