# 构建与打包指南（Windows / macOS）

## 产物一览

| 平台 | 产物 | 说明 |
|---|---|---|
| Windows x64 | `AlienTestTools-Setup-<version>.exe` | NSIS 安装包：可选安装目录、当前用户安装、无需管理员 |
| Windows x64 | `AlienTestTools-<version>-Portable.exe` | 便携版：免安装，数据保存在 exe 旁 `data/` 目录 |
| macOS Intel | `AlienTestTools-<version>-x64.dmg` | 拖入 Applications 即安装 |
| macOS Apple Silicon | `AlienTestTools-<version>-arm64.dmg` | 同上，M 系列芯片 |

产物输出目录：`dist/`。

## 关键配置说明（package.json → build）

- `asar: true`：应用源码打包进 `app.asar`（加载更快、防误改）。运行时所有写入均走 userData 或用户选择目录，不写应用目录，故 asar 安全。
- `files`：除 `src/**/*` 外包含 `assets/icon.ico / icon.icns / icon.png`（修复旧版运行时窗口图标未打包的问题）。
- `mac`：`hardenedRuntime` + `build/entitlements.mac.plist`（Electron 必需 entitlements）；`afterSign: build/notarize.js` 条件公证。
- **数据目录平台差异**（`src/main/portable.js`）：
  - Windows：exe 旁 `data/`（便携与安装版一致，配置随包走）
  - macOS：系统 userData（`~/Library/Application Support/AlienTestTools`）。写入 .app 包内会破坏签名并被 Gatekeeper 拦截，故 macOS 不做 portable 覆盖。

## 本地构建

```bash
npm ci

# Windows（在 Windows 上）
npm run build:win          # NSIS + Portable
npm run build:nsis         # 仅安装包
npm run build:portable     # 仅便携版

# macOS（必须在 macOS 上）
npm run build:mac          # x64 + arm64 两个 DMG
```

> **跨平台限制**：electron-builder 不支持从 Windows/Linux 交叉构建 macOS 目标（DMG 制作与签名依赖 macOS 工具链）。Windows 机器上请走 CI 或在 Mac 上构建；macOS 上可构建 Windows 目标。

### 重新生成品牌图标

```bash
npm i --no-save sharp png2icons
node assets/generate-icons.js   # 由 assets/icon.svg 生成 png/icns/ico
```

## CI 一次产出双平台（推荐）

`.github/workflows/build.yml`：`windows-latest` + `macos-15` 矩阵（macos-latest 已升至 macOS 26，与 electron-builder 24 的 DMG 脚本不兼容，故固定 macos-15），Node 22，`npm ci` 后分别执行 `build:win` / `build:mac`（`--publish never`，只产 artifact 不发 release），产物上传为 `windows-installers` / `macos-installers`。

触发方式：
- Actions 页面手动运行（workflow_dispatch）
- 推送版本标签：`git tag v0.1.0 && git push origin v0.1.0`

## 签名与公证（可选）

**未签名/未公证的 macOS 包**会被 Gatekeeper 拦截，放行方式：
- 右键 → 打开（首次），或
- `xattr -cr /Applications/AlienTestTools.app`
- 提示「已损坏」通常也是 quarantine 所致，同上处理

**启用签名 + 公证**（需 Apple Developer 账号，$99/年）：在 CI secrets 或本地环境配置：

| 变量 | 用途 |
|---|---|
| `CSC_LINK` | 签名证书（macOS: Developer ID Application .p12 的 base64；Windows: 代码签名 .p12） |
| `CSC_KEY_PASSWORD` | 证书密码 |
| `APPLE_ID` | Apple ID 邮箱 |
| `APPLE_APP_SPECIFIC_PASSWORD` | App 专用密码（appleid.apple.com 生成） |
| `APPLE_TEAM_ID` | 开发者团队 ID |

凭证齐备时 `build/notarize.js`（afterSign）自动公证；缺凭证则跳过并产出未公证包。Windows 未签名时 SmartScreen 会提示「更多信息 → 仍要运行」。

## 构建后验证清单

1. 安装/解压后启动：窗口图标、三套主题、字体（Chakra Petch / IBM Plex Sans / JetBrains Mono）正常
2. Fiddler 保存规则 → Windows 落在 exe 旁 `data/fiddler-rules.json`；macOS 落在 `~/Library/Application Support/AlienTestTools/fiddler-rules.json`
3. Record Test 导出 → 用户选择目录，三个文件（json/spec/html）齐全
4. 便携版：整目录拷贝后配置仍在

## 常见问题

- **Windows 上 `npm run build:mac` 报错**：预期行为，见跨平台限制，用 CI。
- **开发环境启动崩溃 `ipcMain undefined`**：shell 设置了 `ELECTRON_RUN_AS_NODE=1`，用 `env -u ELECTRON_RUN_AS_NODE npm start`。
- **修改图标后构建未更新**：确认重新运行了 generate-icons.js，且 `files` 包含对应图标文件。