# 测试指南

## ✅ 构建已完成

生成的文件：
- **便携版**: `dist/AlienTestTools-0.1.0.exe` (110 MB)
- **安装版**: `dist/AlienTestTools Setup 0.1.0.exe` (110 MB)
- **开发版**: `dist/win-unpacked/AlienTestTools.exe`

## 测试步骤

### 1. 测试便携版（推荐）

```bash
# 直接运行便携版
dist/AlienTestTools-0.1.0.exe
```

**预期行为**：
- ✅ 应用启动
- ✅ 自动打开 DevTools（开发者工具）
- ✅ 控制台显示：`[preload] alienAPI exposed successfully!`
- ✅ 控制台显示：`[app.js] window.alienAPI: [object Object]`
- ✅ 应用目录下生成 `preload-debug.log` 文件

### 2. 测试 JSON 格式化功能

1. 点击左侧 "JSON 格式化工具"
2. 粘贴你的测试 JSON：
   ```json
   {
     "env": {
       "ANTHROPIC_BASE_URL": "https://openrouter.ai/api",
       "ANTHROPIC_MODEL": "anthropic/claude-sonnet-4.6"
     },
     "model": "opus",
     "effortLevel": "xhigh"
   }
   ```
3. 点击 "格式化" 按钮
4. **预期结果**：JSON 被格式化显示，不应该看到错误 `Cannot read properties of undefined`

### 3. 测试 JSON 对比功能

1. 点击左侧 "JSON 对比工具"
2. 在左侧粘贴原始 JSON
3. 在右侧粘贴修改后的 JSON
4. 选择对比模式（文本对比 / 结构对比）
5. 点击 "开始对比" 按钮
6. **预期结果**：显示差异高亮

### 4. 测试便携性

便携版应该：
- ✅ 数据目录在 `.\data\` 下（应用同级目录）
- ✅ 不写入注册表
- ✅ 可以复制到 U 盘运行

检查：
```bash
# 查看应用目录，应该有 data 文件夹
ls dist/
```

## 如果仍然报错

### 错误：`Cannot read properties of undefined (reading 'formatJSON')`

**原因**: `window.alienAPI` 未定义

**调试步骤**：

1. **检查 DevTools 控制台**（自动打开）
   - 如果看到 `[preload] alienAPI exposed successfully!` → preload 正常
   - 如果没有看到 → preload 未执行

2. **检查 preload-debug.log**
   ```bash
   # 在应用目录下应该有这个文件
   cat preload-debug.log
   ```
   
   应该包含：
   ```
   [preload] Starting preload script...
   [preload] process.type: renderer
   [preload] electron version: 44.6.0
   [preload] Exposing alienAPI...
   [preload] alienAPI exposed successfully!
   ```

3. **如果 preload-debug.log 不存在或为空**
   - preload.js 根本没有执行
   - 可能是 Electron 版本问题或 asar 路径问题

### 解决方案：重新构建不使用 asar

修改 `package.json`：

```json
"build": {
  "win": {
    "asar": false
  }
}
```

然后：
```bash
# 清理并重新构建
rm -rf dist
npm run build
```

## 验证修复

修复成功的标志：

1. ✅ DevTools 控制台显示：
   ```
   [preload] alienAPI exposed successfully!
   [app.js] window.alienAPI: [object Object]
   [app.js] Available methods: formatJSON, minifyJSON, validateJSON, compareTextDiff, compareTreeDiff
   ```

2. ✅ 点击格式化按钮不报错

3. ✅ JSON 成功格式化显示

4. ✅ JSON 对比功能正常工作

## 已实施的修复

如果你之前遇到了错误，以下修复已经应用：

1. ✅ 禁用 sandbox 模式 (`src/main/index.js`)
2. ✅ 添加调试日志 (`src/preload.js`)
3. ✅ 自动打开 DevTools
4. ✅ 添加 API 检测 (`src/renderer/app.js`)
5. ✅ 配置 asar: false (需要重新构建生效)

## 下一步

如果测试通过：
- ✅ 项目开发完成
- ✅ 可以分发 `AlienTestTools-0.1.0.exe`
- ✅ 或者安装 `AlienTestTools Setup 0.1.0.exe`

如果测试失败：
- 检查 `preload-debug.log`
- 查看 DevTools 控制台错误
- 参考 `FIX-SUMMARY.md` 中的故障排查步骤
