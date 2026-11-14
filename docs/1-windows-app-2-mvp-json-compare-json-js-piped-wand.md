# AlienTestTools — MVP 规划（JSON 格式化 + JSON 对比）

## Context

用户要一个 Windows 桌面测试工具箱，Electron 实现，每个工具一个模块。MVP 只做 JSON 格式化 + JSON 对比（含文本差异和结构化高亮）。单 exe 安装包，不写注册表，完全便携。

## 项目结构

```
i:\AI_Projects\AlienTestTools\
├── src/
│   ├── main/
│   │   ├── index.js          # Electron 主进程、窗口生命周期
│   │   └── portable.js       # 便携策略：覆盖 userData 到 .\data\，禁止注册表
│   ├── preload.js            # contextBridge 暴露 API
│   ├── renderer/
│   │   ├── index.html        # 外壳：sidebar + 内容区
│   │   ├── styles.css        # 全局样式
│   │   ├── app.js            # 路由：sidebar 点击切换工具
│   │   ├── tools/
│   │   │   ├── base-tool.js  # 抽象契约 mount/unmount
│   │   │   ├── json-formatter/
│   │   │   │   ├── formatter.js
│   │   │   │   └── formatter.html
│   │   │   └── json-compare/
│   │   │       ├── compare.js
│   │   │       ├── compare.html
│   │   │       ├── text-diff.js   # 文本差异（diff 包）
│   │   │       └── tree-diff.js   # 结构化高亮（jsondiffpatch）
│   │   └── components/
│   │       ├── sidebar.js
│   │       └── notification.js
│   └── assets/               # 图标 .ico / .png
├── build/                    # NSIS 脚本
├── dist/                     # 构建输出
├── package.json
├── electron-builder.json
└── readme.md
```

## 依赖选择

- `jsondiffpatch` — 结构化树差异（delta 遍历 + 高亮）
- `diff` — 行级文本差异
- `electron-builder` — 打包成单 exe + NSIS 安装包

## UI 布局

- 左侧 sidebar（200px，图标+文字），右侧内容区
- JSON Formatter：输入 textarea → 输出格式化/压缩
- JSON Compare：左右两个 textarea → 顶部 Tab「文本差异 / 结构差异」

## 便携策略（无注册表）

1. `app.setPath('userData', join(app.getAppPath(), '..', 'data'))` — 配置写入 exe 同级 `data/`
2. 不使用 `autoUpdater`（它会写注册表）
3. NSIS 脚本显式跳过 `WriteRegStr` 和「开机自启」

## 实施顺序

1. 项目脚手架：`npm init`，装依赖，写 `package.json` scripts
2. 主进程：`main/index.js` + `portable.js` + `preload.js`
3. UI 外壳：`index.html` + `styles.css` + `app.js`（sidebar + 路由框架）
4. JSON Formatter 工具
5. JSON Compare — 文本差异
6. JSON Compare — 结构差异
7. 比较器组装 + compare.html + Tab 切换
8. 构建配置：`electron-builder.json` + NSIS 脚本 + 图标
9. 端到端验证

## 验证清单

- `npm start` 启动正常，sidebar 切换无报错
- 格式化/压缩/校验 JSON 正常
- 文本差异：`+`/`-` 行高亮正确
- 结构差异：仅不同 key/value 高亮
- 便携检查：exe 从临时目录运行，注册表无写入（regedit 搜 AlienTestTools = 0）
- 配置生成在 `.\data\config.json`，不在 %APPDATA%
- `npm run build` 产出 `dist/AlienTestTools-setup-<version>.exe`，安装后功能正常

## 下一步

批准后开始第 1 步：脚手架。
