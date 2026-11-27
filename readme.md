# AlienTestTools

AlienTestTools 是一款基于 Electron 的离线桌面测试工具包，提供 Windows 与 macOS 安装包。集成八大工具：JSON 格式化、JSON/文本/代码对比、HTTP 请求调试（cURL 导入）、Fiddler 抓包与 Mock、操作录制并一键生成 Playwright 脚本。界面采用深空控制台风格设计，深色科技、精修浅色、Cyberpunk 三主题可切换；数据全部本地存储，开箱即用。

安装包下载：[GitHub Releases](https://github.com/Alien-AI-Dream/AlienTestTools/releases/latest)（Windows NSIS 安装包 / 便携版，macOS x64 / arm64 DMG）。

![JSON 格式化与树形浏览](docs/screenshots/formatter-deep-space.png)

## 功能一览

| 工具 | 能力 |
|---|---|
| JSON 格式化 | 格式化 / 压缩 / 校验、可折叠树形浏览、搜索定位、错误位置上下文 |
| JSON 对比 | 文本差异 + 结构差异双视图 |
| String 对比 | 字符级 / 单词级差异，输入框内原位高亮 |
| Code 对比 | 行级差异逐行标注 新增 / 删除 / 修改，修改行词级高亮；双栏对齐 / 统一视图、差异导航、文件导入 |
| Request | HTTP 调试、cURL 一键导入、Headers/Params/Body 编辑、响应查看 |
| Fiddler | 请求捕获、Mock 规则（匹配/状态码/延迟）、规则导入导出 |
| Record Test | 录制操作与 API 调用、自动关联、生成 Playwright 脚本 |
| 设置 | 三主题切换（深空控制台 / 精修浅色 / Cyberpunk） |

![Code 对比：逐行标注与词级高亮](docs/screenshots/code-compare-deep-space.png)

![主题设置](docs/screenshots/settings-light.png)

## 快速开始

```bash
npm install
npm start
```

快捷键 `Ctrl+1..8` 切换工具。要求 Node.js ≥ 22。

## 构建安装包

```bash
npm run build:win   # Windows：NSIS 安装包 + 便携版
npm run build:mac   # macOS：x64 / arm64 DMG（需在 macOS 上运行）
```

双平台也可通过 GitHub Actions 一次产出（`.github/workflows/build.yml`，推送 `v*` 标签或手动触发）。详见 [构建与打包指南](docs/BUILD-INSTRUCTIONS.md)。

## 技术栈

- Electron 44 + 原生 ES Modules（无前端框架、无打包器）
- 分层 CSS 设计令牌体系（`src/renderer/styles/`），三主题共享同一套语义令牌
- 本地打包字体：Chakra Petch / IBM Plex Sans / JetBrains Mono（离线可用）
- 共享渲染组件：SVG 图标库、Toast、动效辅助（`src/renderer/components/`）
- 依赖仅 `diff` 与 `jsondiffpatch`

![String 对比原位高亮](docs/screenshots/string-compare-overlay.png)

## 目录结构

```
src/main/       主进程：窗口、IPC、Fiddler 与录制会话
src/preload.js  渲染桥（contextIsolation 开启）
src/renderer/   UI：外壳、工具模块、样式令牌、共享组件
src/shared/     主/渲染共用逻辑（请求关联、脚本生成）
build/          macOS entitlements 与公证钩子
docs/           结构、主题、构建文档
tests/          单元测试与冒烟脚本
```

## 测试

```bash
node tests/unit/record-correlation.test.js
node tests/unit/record-session-state.test.js
node tests/unit/code-diff.test.js
```

## 许可证

[MIT](LICENSE)