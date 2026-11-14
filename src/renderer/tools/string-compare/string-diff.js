export async function stringDiff(left, right, mode = 'chars') {
  const result = await window.alienAPI.stringDiff(left, right, mode);

  if (result && !result.success) {
    throw new Error(result.error || '对比失败');
  }

  const changes = result.changes || result;

  // 统计信息
  const stats = {
    added: 0,
    removed: 0,
    unchanged: 0,
  };

  changes.forEach(c => {
    if (c.added) {
      stats.added += c.value.length;
    } else if (c.removed) {
      stats.removed += c.value.length;
    } else {
      stats.unchanged += c.value.length;
    }
  });

  // 生成左侧高亮（显示删除内容）
  const leftHighlight = changes.map(c => {
    if (c.removed) {
      return `<span class="highlight-chunk remove">${escapeHtml(c.value)}</span>`;
    } else if (!c.added) {
      return `<span class="highlight-chunk unchanged">${escapeHtml(c.value)}</span>`;
    }
    return '';
  }).join('');

  // 生成右侧高亮（显示新增内容）
  const rightHighlight = changes.map(c => {
    if (c.added) {
      return `<span class="highlight-chunk add">${escapeHtml(c.value)}</span>`;
    } else if (!c.removed) {
      return `<span class="highlight-chunk unchanged">${escapeHtml(c.value)}</span>`;
    }
    return '';
  }).join('');

  // 渲染差异结果
  const diffHtml = changes.map(c => {
    const cls = c.added ? 'add' : c.removed ? 'remove' : 'unchanged';
    const escaped = escapeHtml(c.value);

    // 为了更清晰显示，将换行符转换为可见标记
    const displayValue = escaped
      .replace(/\n/g, '<span class="newline-marker">↵</span>\n');

    return `<span class="diff-chunk ${cls}">${displayValue}</span>`;
  }).join('');

  // 返回统计和差异内容
  const html = `
    <div class="diff-stats">
      <div class="stat-item add">
        <span class="stat-label">新增</span>
        <span class="stat-value">${stats.added} 个字符</span>
      </div>
      <div class="stat-item remove">
        <span class="stat-label">删除</span>
        <span class="stat-value">${stats.removed} 个字符</span>
      </div>
      <div class="stat-item unchanged">
        <span class="stat-label">相同</span>
        <span class="stat-value">${stats.unchanged} 个字符</span>
      </div>
    </div>
    <div class="diff-content">${diffHtml}</div>
  `;

  return { html, leftHighlight, rightHighlight };
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
