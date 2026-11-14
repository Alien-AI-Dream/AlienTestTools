# 修复：显示 [object Object] 的问题

## 问题描述

用户输入 JSON 后，点击格式化按钮，结果区域只显示 `[object Object]`，而不是格式化后的 JSON 或错误信息。

## 根本原因

**API 返回格式不匹配**：

- **preload.js** 返回：`{ success: true, result: "..." }` 或 `{ success: false, error: "..." }`
- **formatter.js** 期望：直接返回字符串 `"..."`

当渲染进程尝试将对象直接赋值给 `textarea.value` 时，JavaScript 会调用对象的 `toString()` 方法，返回 `[object Object]`。

## 修复内容

### 1. JSON 格式化工具 (`src/renderer/tools/json-formatter/formatter.js`)

**修改前**：
```javascript
async function run(fn) {
  try {
    const val = await fn(input.value);
    output.value = val;  // ← 直接赋值对象 → [object Object]
    notify('success', 'OK');
  } catch (err) {
    output.value = `错误: ${err.message}`;
    notify('error', err.message);
  }
}
```

**修改后**：
```javascript
async function run(fn) {
  try {
    const result = await fn(input.value);

    // 处理返回的对象格式 { success, result/error }
    if (result && typeof result === 'object') {
      if (result.success) {
        output.value = result.result || result.message || 'OK';
        notify('success', result.message || 'OK');
      } else {
        output.value = `错误: ${result.error}`;
        notify('error', result.error);
      }
    } else {
      // 兼容旧格式：直接返回字符串
      output.value = result;
      notify('success', 'OK');
    }
  } catch (err) {
    output.value = `错误: ${err.message}`;
    notify('error', err.message);
  }
}
```

### 2. 文本差异 (`src/renderer/tools/json-compare/text-diff.js`)

**修改前**：
```javascript
export async function textDiff(left, right) {
  const changes = await window.alienAPI.textDiff(left, right);
  return changes.map(c => {
    // ...
  }).join('');
}
```

**修改后**：
```javascript
export async function textDiff(left, right) {
  const result = await window.alienAPI.textDiff(left, right);

  // 处理返回的对象格式 { success, changes/error }
  if (result && !result.success) {
    throw new Error(result.error || '对比失败');
  }

  const changes = result.changes || result;

  return changes.map(c => {
    // ...
  }).join('');
}
```

### 3. 结构差异 (`src/renderer/tools/json-compare/tree-diff.js`)

**修改前**：
```javascript
export async function treeDiff(leftStr, rightStr) {
  const result = await window.alienAPI.treeDiff(leftStr, rightStr);

  if (result.unchanged) {
    return '<div style="color:var(--accent2);">完全一致</div>';
  }

  const lines = [];
  walkDelta('', result.delta, lines);
  return lines.join('');
}
```

**修改后**：
```javascript
export async function treeDiff(leftStr, rightStr) {
  const result = await window.alienAPI.treeDiff(leftStr, rightStr);

  // 处理返回的对象格式 { success, delta/error }
  if (result && !result.success) {
    throw new Error(result.error || '对比失败');
  }

  const delta = result.delta || result;

  if (!delta || Object.keys(delta).length === 0) {
    return '<div style="color:var(--accent2);">完全一致</div>';
  }

  const lines = [];
  walkDelta('', delta, lines);
  return lines.join('');
}
```

## 测试用例

### 测试 1：有效的 JSON

**输入**：
```json
{
  "env": {
    "ANTHROPIC_BASE_URL": "https://openrouter.ai/api"
  }
}
```

**预期结果**：格式化后的 JSON 显示在结果区域

### 测试 2：无效的 JSON（用户遇到的情况）

**输入**：
```json
{
  "ANTHROPIC_DEFAULT_FABLE_MODEL_NAME": "claude-opus-4-8",222
  "CLAUDE_CODE_SUBAGENT_MODEL": "kiro-claude-opus-4-6",
}
```

**错误**：
- 第 2 行：`222` 是非法值
- 第 3 行：尾随逗号

**预期结果**：
```
错误: Unexpected number in JSON at position 78
```

**修复前**：显示 `[object Object]`  
**修复后**：显示具体的错误信息

## 验证

重新构建后，测试：

1. **格式化功能**：
   - 输入有效 JSON → 显示格式化结果
   - 输入无效 JSON → 显示具体错误信息（不是 `[object Object]`）

2. **压缩功能**：
   - 输入有效 JSON → 显示压缩结果
   - 输入无效 JSON → 显示具体错误信息

3. **校验功能**：
   - 输入有效 JSON → 显示 "JSON 格式正确"
   - 输入无效 JSON → 显示具体错误信息

4. **对比功能**：
   - 有效 JSON → 显示差异高亮
   - 无效 JSON → 显示具体错误信息

## 根本解决方案的建议

为了避免类似问题，可以考虑统一 API 返回格式：

**选项 A**：所有 API 都返回对象格式（当前方案）
```javascript
{ success: true, result: "..." }
{ success: false, error: "..." }
```

**选项 B**：所有 API 都直接返回结果，错误通过 Promise rejection 抛出
```javascript
// 成功
return "formatted json";

// 失败
throw new Error("Invalid JSON");
```

当前修复采用了**选项 A**，并在渲染进程做兼容处理。
