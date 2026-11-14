export async function textDiff(left, right) {
  const result = await window.alienAPI.textDiff(left, right);

  // 处理返回的对象格式 { success, changes/error }
  if (result && !result.success) {
    throw new Error(result.error || '对比失败');
  }

  const changes = result.changes || result;

  return changes.map(c => {
    const cls = c.added ? 'add' : c.removed ? 'remove' : 'unchanged';
    const escaped = escapeHtml(c.value);
    return `<div class="diff-line ${cls}">${escaped}</div>`;
  }).join('');
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
