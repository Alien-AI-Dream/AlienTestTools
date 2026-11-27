const BADGES = {
  add: '＋ 新增',
  del: '− 删除',
  mod: '～ 修改',
};

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function segsHtml(segs, side) {
  const cls = side === 'left' ? 'seg-del' : 'seg-add';
  return segs.map(s => (s.changed
    ? `<mark class="code-seg ${cls}">${escapeHtml(s.text)}</mark>`
    : escapeHtml(s.text))).join('');
}

function textHtml(row, pane) {
  const segs = pane === 'left' ? row.leftSegs : row.rightSegs;
  if (segs) return segsHtml(segs, pane);
  const text = pane === 'left' ? row.leftText : row.rightText;
  return escapeHtml(text ?? '');
}

function badgeHtml(type) {
  return type === 'equal'
    ? '<span class="code-badge"></span>'
    : `<span class="code-badge ${type}">${BADGES[type]}</span>`;
}

function numHtml(num) {
  return `<span class="code-num">${num ?? ''}</span>`;
}

// 将连续的非相同行折叠为一处差异，供导航定位
export function changeGroups(rows) {
  const groups = [];
  const rowGroup = new Array(rows.length).fill(-1);
  let current = -1;
  rows.forEach((row, idx) => {
    if (row.type === 'equal') {
      current = -1;
      return;
    }
    if (current === -1) {
      current = groups.length;
      groups.push(idx);
    }
    rowGroup[idx] = current;
  });
  return { groups, rowGroup };
}

function changeAttr(rowGroup, idx) {
  const g = rowGroup[idx];
  return g >= 0 ? ` data-change="${g}"` : '';
}

function splitRow(row, pane, rowGroup, idx) {
  const num = pane === 'left' ? row.leftNum : row.rightNum;
  const text = pane === 'left' ? row.leftText : row.rightText;
  const attr = changeAttr(rowGroup, idx);
  if (text === null || num === null) {
    return `<div class="code-row filler"${attr}>${numHtml(null)}<span class="code-badge"></span><span class="code-text"></span></div>`;
  }
  return `<div class="code-row t-${row.type}"${attr}>${numHtml(num)}${badgeHtml(row.type)}<span class="code-text">${textHtml(row, pane)}</span></div>`;
}

export function renderSplit(rows, stats, rowGroup) {
  const leftRows = rows.map((row, idx) => splitRow(row, 'left', rowGroup, idx)).join('');
  const rightRows = rows.map((row, idx) => splitRow(row, 'right', rowGroup, idx)).join('');
  return `
    <div class="code-split">
      <div class="code-pane">
        <div class="code-pane-head"><span>原始代码</span><span class="code-pane-meta">${stats.leftTotal} 行</span></div>
        <div class="code-pane-body">${leftRows}</div>
      </div>
      <div class="code-pane">
        <div class="code-pane-head"><span>修改后代码</span><span class="code-pane-meta">${stats.rightTotal} 行</span></div>
        <div class="code-pane-body">${rightRows}</div>
      </div>
    </div>`;
}

export function renderUnified(rows, rowGroup) {
  const parts = [];
  rows.forEach((row, idx) => {
    const attr = changeAttr(rowGroup, idx);
    if (row.type === 'equal') {
      parts.push(`<div class="code-row t-equal">${numHtml(row.leftNum)}${numHtml(row.rightNum)}<span class="code-badge"></span><span class="code-text">${escapeHtml(row.leftText)}</span></div>`);
    } else if (row.type === 'del') {
      parts.push(`<div class="code-row t-del"${attr}>${numHtml(row.leftNum)}${numHtml(null)}${badgeHtml('del')}<span class="code-text">${escapeHtml(row.leftText)}</span></div>`);
    } else if (row.type === 'add') {
      parts.push(`<div class="code-row t-add"${attr}>${numHtml(null)}${numHtml(row.rightNum)}${badgeHtml('add')}<span class="code-text">${escapeHtml(row.rightText)}</span></div>`);
    } else {
      parts.push(`<div class="code-row t-mod t-mod-old"${attr}>${numHtml(row.leftNum)}${numHtml(null)}${badgeHtml('mod')}<span class="code-text">${segsHtml(row.leftSegs, 'left')}</span></div>`);
      parts.push(`<div class="code-row t-mod t-mod-new"${attr}>${numHtml(null)}${numHtml(row.rightNum)}${badgeHtml('mod')}<span class="code-text">${segsHtml(row.rightSegs, 'right')}</span></div>`);
    }
  });
  return `
    <div class="code-unified code-pane">
      <div class="code-pane-head"><span>统一视图 · 旧行号 / 新行号</span><span class="code-pane-meta">${rows.length} 行</span></div>
      <div class="code-pane-body">${parts.join('')}</div>
    </div>`;
}

export function renderStats(stats) {
  const items = [
    ['add', '新增', stats.added],
    ['remove', '删除', stats.removed],
    ['mod', '修改', stats.modified],
    ['unchanged', '相同', stats.unchanged],
  ];
  return items.map(([cls, label, value]) => `
    <div class="stat-item ${cls}">
      <span class="stat-label">${label}</span>
      <span class="stat-value">${value} 行</span>
    </div>`).join('');
}

export function renderIdentical() {
  return '<div class="code-identical">✓ 两份代码完全一致，没有差异</div>';
}