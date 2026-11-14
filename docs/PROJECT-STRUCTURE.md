# Project Structure Guide

This project keeps the runtime app code under `src`, which is the main source directory for the application.

## 2026-11-14 视觉升级后的渲染层结构

全局样式 `src/renderer/styles.css` 已删除，拆分为 `src/renderer/styles/` 分层架构（按此顺序在 `index.html` 中链接）：

- `styles/fonts.css` — 本地打包字体 @font-face（woff2 位于 `src/renderer/assets/fonts/`，含 OFL 许可证；离线可用，随 `build.files: src/**/*` 自动打包）
- `styles/tokens.css` — 设计令牌：三套主题 `deep-space`（默认）/ `light` / `cyberpunk`，所有颜色经语义令牌 + `*-rgb` 通道变量合成
- `styles/base.css` — 重置、氛围层（网格/扫描线/噪点）、滚动条、焦点环、动效关键帧、prefers-reduced-motion
- `styles/layout.css` — 纯布局基元（从旧 styles.css 吸收）
- `styles/shell.css` — 侧边栏导航栏、工具头部、视图过渡、骨架屏
- `styles/components.css` — 按钮/输入/卡片/标签页/Toast/空状态/错误面板/JSON 语法/Diff 配色
- `styles/tools/*.css` — 每个工具一个文件，与工具模块一一对应

共享渲染组件位于 `src/renderer/components/`：

- `icons.js` — 统一内联 SVG 图标库（替代全部 emoji）+ alien logo
- `toast.js` — 共享通知 `notify(type, msg)`（替代全部原生 alert）
- `motion.js` — 工具挂载错峰浮现 + reduced-motion 检测

主题切换：`theme-manager.js`（`data-theme` + localStorage `app-theme` + `themeChanged` 事件 + startViewTransition 交叉淡化）。旧 catppuccin 存储值自动回退到 deep-space。

## Core layout

- `src/main/` - Electron main-process bootstrap, window creation, IPC, and app lifecycle.
- `src/preload.js` - Bridge exposed to the renderer.
- `src/renderer/` - UI layer and browser logic.
- `src/renderer/tools/` - each tool is stored in its own folder and treated as a functional module.
- `src/shared/` - shared logic used by both main and renderer, including record correlation and trace generation.

## Functional modules

The renderer tool modules are already organized by responsibility:

- `fiddler/` - Fiddler capture and inspection
- `json-compare/` - JSON diff and comparison
- `json-formatter/` - JSON formatting and pretty print
- `record-test/` - session recording and trace generation
- `request/` - HTTP request handling
- `settings/` - settings UI
- `string-compare/` - text diff and comparison

This is the cleanest structure for the current codebase because the tool folders map directly to product features while the framework-level folders (`main`, `renderer`, `shared`) remain separate from business logic.

## Test layout

- `tests/smoke/` - smoke tests, launch probes, and runtime checks
- `tests/unit/` - unit tests for logic modules
- `tests/manual/` - browser/manual validation pages and notes

## Docs and support layout

- `docs/` - project notes, specs, build notes, bugfix records, and architecture summaries
- `scripts/` - Windows or dev automation scripts used for launch and maintenance
- `logs/` - runtime and debug logs that are useful for troubleshooting, but not part of source code
- `archive/` - historical or legacy project files that should not remain in the root workspace

## Root-level policy

The project root now stays focused on package metadata, source entry points, and top-level runtime directories. Feature code, test code, docs, and transient operational files are separated into dedicated folders.

The repository structure is now organized to keep app code, tests, documentation, tooling, and operational artifacts separated by responsibility.
