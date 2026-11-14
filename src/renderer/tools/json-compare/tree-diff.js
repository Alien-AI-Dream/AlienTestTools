export async function treeDiff(leftStr, rightStr) {
  const result = await window.alienAPI.treeDiff(leftStr, rightStr);

  // 处理返回的对象格式 { success, delta/error }
  if (result && !result.success) {
    throw new Error(result.error || '对比失败');
  }

  const delta = result.delta || result;

  if (!delta || Object.keys(delta).length === 0) {
    return '<div class="tree-identical">完全一致</div>';
  }

  const lines = [];
  walkDelta('', delta, lines);
  return lines.join('');
}

function walkDelta(path, delta, lines) {
  if (Array.isArray(delta)) {
    // jsondiffpatch array format: [oldValue, newValue] or [newValue] for addition
    if (delta.length === 1) {
      lines.push(`<div class="tree-node"><span class="tree-key">${esc(path)}</span>: <span class="add">新增 ${fmt(delta[0])}</span></div>`);
    } else if (delta.length === 2) {
      lines.push(`<div class="tree-node"><span class="tree-key">${esc(path)}</span>: <span class="tree-diff">${fmt(delta[0])} → ${fmt(delta[1])}</span></div>`);
    } else if (delta.length === 3 && delta[2] === 0) {
      lines.push(`<div class="tree-node"><span class="tree-key">${esc(path)}</span>: <span class="remove">删除 ${fmt(delta[0])}</span></div>`);
    }
    return;
  }

  if (typeof delta === 'object' && delta !== null) {
    for (const key of Object.keys(delta)) {
      if (key.startsWith('_')) continue; // skip internal keys
      const childPath = path ? `${path}.${key}` : key;
      walkDelta(childPath, delta[key], lines);
    }
  }
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function fmt(v) {
  if (v === undefined) return 'undefined';
  if (v === null) return 'null';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
