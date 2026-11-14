# 问题修复总结

## 你遇到的问题

```
错误: Cannot read properties of undefined (reading 'formatJSON')
```

## 根本原因

`window.alienAPI` 是 `undefined`，说明 preload.js 没有成功将 API 暴露到渲染进程。

## 已实施的修复

### 1. 禁用 Sandbox 模式
**文件**: `src/main/index.js`

```javascript
webPreferences: {
  preload: path.join(__dirname, '..', 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: false,  // ← 新增：确保 preload 能访问 Node.js 模块
}
```

在新版 Electron (v20+) 中，默认启用了 sandbox，可能导致 preload 脚本无法正常加载 Node.js 模块（如 `diff`、`jsondiffpatch`）。

### 2. 添加调试日志
**文件**: `src/preload.js`

- 现在会写入 `preload-debug.log` 文件记录执行过程
- 记录关键步骤：启动、API 暴露、错误信息

### 3. 启动时自动打开 DevTools
**文件**: `src/main/index.js`

```javascript
mainWindow.webContents.openDevTools();
```

### 4. 渲染进程启动检测
**文件**: `src/renderer/app.js`

- 已有检测代码，会在控制台输出 `window.alienAPI` 状态
- 如果 API 未定义会弹出警告

### 5. 禁用 asar 打包
**文件**: `package.json`

```json
"win": {
  "asar": false
}
```

避免 asar 打包可能导致的路径问题。

## 测试步骤

### 方法 1：运行开发版本（推荐）

1. 双击 `test-app.bat`
2. 观察控制台输出，应该看到：
   ```
   [preload] alienAPI exposed successfully!
   [app.js] window.alienAPI: [object Object]
   ```
3. 检查生成的 `preload-debug.log` 文件

### 方法 2：重新构建

```bash
npm run build
```

如果下载 Electron 失败，使用镜像：

```bash
set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
npm install --force
npm run build
```

## 预期结果

修复后：
- ✅ 控制台显示 `alienAPI exposed successfully`
- ✅ JSON 格式化工具正常工作
- ✅ JSON 对比工具正常工作
- ✅ preload-debug.log 显示完整的执行日志

## 如果仍然失败

可能需要：

1. **降级 Electron 版本**：
   ```bash
   npm install electron@30.0.0 --save-dev
   npm run build
   ```

2. **检查 preload-debug.log**，查看具体错误

3. **检查控制台错误消息**，DevTools 会自动打开

## 相关文件

- 修复说明：`BUILD-INSTRUCTIONS.md`
- 测试脚本：`test-app.bat`
- 主进程：`src/main/index.js`
- Preload：`src/preload.js`
- 渲染进程：`src/renderer/app.js`
