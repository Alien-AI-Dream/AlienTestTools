import { notify } from '../../components/toast.js';
import { icon } from '../../components/icons.js';

export default {
  html: `
    <div class="record-test-tool">
      <div class="tool-header record-test-header">
        <span class="tool-icon">${icon('video', 22)}</span>
        <div class="tool-title-wrap">
          <h2>Record Test</h2>
          <div class="tool-subtitle">操作录制 · API 关联 · Playwright 脚本生成</div>
        </div>
        <div class="tool-actions record-actions">
          <span id="recordStateBadge" class="status-badge stopped">Stopped</span>
          <button id="recordStartBtn">${icon('play', 15)} 开始录制</button>
          <button id="recordStopBtn" class="secondary">${icon('stop', 15)} 停止</button>
          <button id="recordExportBtn" class="secondary">${icon('download', 15)} 导出</button>
        </div>
      </div>

      <div class="record-grid">
        <section class="record-panel">
          <h3>录制配置</h3>

          <label class="field">
            目标网址
            <input id="recordUrlInput" value="https://example.com" />
          </label>

          <label class="field">
            说明
            <textarea id="recordNoteInput" rows="3" placeholder="例如：登录流程录制、搜索页面验证"></textarea>
          </label>

          <label class="field">
            录制模式
            <select id="recordModeSelect">
              <option value="ultra" selected>超极简 JSON（仅动作 + 请求）</option>
              <option value="minimal">极简 JSON（动作 + 请求 + 轻量链路）</option>
              <option value="balanced">标准 JSON（动作 + 请求 + 快照 + 轨迹）</option>
              <option value="debug">完整调试 JSON（含全部细节）</option>
            </select>
          </label>

          <label class="field">
            输入抖动阈值
            <select id="recordInputDebounceSelect">
              <option value="250" selected>250ms</option>
              <option value="500">500ms</option>
            </select>
          </label>

          <div class="field">
            <span>状态</span>
            <div id="recordSummary" class="empty">尚未开始录制</div>
          </div>
        </section>

        <section class="record-panel">
          <h3>会话记录</h3>
          <div id="sessionList" class="snapshot-list">
            <div class="empty">暂无会话</div>
          </div>
        </section>
      </div>

      <div class="record-grid equal-panels">
        <section class="record-panel">
          <h3>操作事件</h3>
          <div id="actionList" class="action-list">
            <div class="empty">等待录制中...</div>
          </div>
        </section>

        <section class="record-panel">
          <h3>API 关联</h3>
          <div id="requestList" class="request-list">
            <div class="empty">暂无请求关联</div>
          </div>
        </section>
      </div>

      <section class="record-panel">
        <div class="script-header">
          <h3>生成脚本</h3>
          <button id="copyScriptBtn" class="script-copy-btn" type="button">${icon('copy', 14)} 复制脚本</button>
        </div>
        <pre id="generatedScriptPreview" class="snapshot-preview">暂无脚本</pre>
      </section>

      <section class="record-panel">
        <h3>页面快照</h3>
        <div id="snapshotList" class="snapshot-list">
          <div class="empty">暂无快照</div>
        </div>
      </section>
    </div>
  `,

  mount(container) {
    const state = {
      sessionId: null,
      running: false,
      actions: [],
      requests: [],
      snapshots: [],
      generatedScript: [],
      apiChains: [],
      sessions: [],
      expandedActionIds: new Set(),
    };

    function setBadge() {
      const badge = container.querySelector('#recordStateBadge');
      badge.textContent = state.running ? 'Recording' : 'Stopped';
      badge.classList.toggle('stopped', !state.running);
    }

    function renderSessionList() {
      const list = container.querySelector('#sessionList');
      if (!state.sessions.length) {
        list.innerHTML = '<div class="empty">暂无会话</div>';
        return;
      }

      list.innerHTML = state.sessions.map((session) => `
        <div class="list-item">
          <div class="meta">
            <strong>${session.name || 'Unnamed Session'}</strong>
            <span>${session.status || 'stopped'}</span>
          </div>
          <div>${session.url || 'N/A'}</div>
          <div>${new Date(session.createdAt || Date.now()).toLocaleString()}</div>
        </div>
      `).join('');
    }

    function renderActions() {
      const list = container.querySelector('#actionList');
      if (!state.actions.length) {
        list.innerHTML = '<div class="empty">等待录制中...</div>';
        return;
      }

      list.innerHTML = state.actions.map((action) => {
        const chain = state.apiChains.find((entry) => entry.actionId === action.id) || null;
        const confidence = chain?.confidence || 0;
        const confidenceLabel = confidence >= 0.8 ? 'high' : confidence >= 0.5 ? 'medium' : 'low';
        const chainSummary = chain ? `${chain.summary}` : '无关联 API';
        const isExpanded = Boolean(action.id && state.expandedActionIds.has(action.id));
        const requestHtml = chain && Array.isArray(chain.requests) && chain.requests.length
          ? chain.requests.map((request) => `
              <div class="chain-request">
                <div class="meta">
                  <span>${request.method || 'GET'}</span>
                  <span class="pill ${request.classification || 'background'}">${request.classification || 'background'}</span>
                </div>
                <div>${request.url || 'N/A'}</div>
                <div>${request.detail && request.detail.summary ? request.detail.summary : '无更细节说明'}</div>
                <div>${request.detail && Array.isArray(request.detail.parameterMatches) && request.detail.parameterMatches.length ? `params: ${request.detail.parameterMatches.map((entry) => entry.key).join(', ')}` : 'params: none'}</div>
              </div>
            `).join('')
          : '<div class="empty">无关联 API</div>';

        return `
          <div class="list-item">
            <div class="meta">
              <strong>${action.type || 'action'}</strong>
              <span class="confidence-tag ${confidenceLabel}">${confidenceLabel}</span>
            </div>
            <div>${action.target?.selector || action.target?.text || 'unknown'}</div>
            <div>${action.target?.text || ''}</div>
            <div>${chainSummary}</div>
            <details class="chain-detail" data-action-id="${action.id || ''}" ${isExpanded ? 'open' : ''}>
              <summary>查看 API 链路详情</summary>
              <div class="chain-detail-body">
                ${requestHtml}
              </div>
            </details>
            <div>${action.beforeSnapshot ? `before: ${describeSnapshot(action.beforeSnapshot)}` : 'before: n/a'}</div>
            <div>${action.afterSnapshot ? `after: ${describeSnapshot(action.afterSnapshot)}` : 'after: n/a'}</div>
          </div>
        `;
      }).join('');
    }

    function renderRequests() {
      const list = container.querySelector('#requestList');
      if (!state.requests.length) {
        list.innerHTML = '<div class="empty">暂无请求关联</div>';
        return;
      }

      list.innerHTML = state.requests.map((req) => {
        const confidence = Number(req.confidence || 0);
        const confidenceText = confidence >= 0.8 ? 'high' : confidence >= 0.5 ? 'medium' : 'low';
        const confidenceValue = confidence ? `${Math.round(confidence * 100)}%` : '0%';

        return `
          <div class="list-item">
            <div class="meta">
              <span>${req.method || 'GET'}</span>
              <span class="pill ${req.classification || 'background'}">${req.classification || 'background'}</span>
            </div>
            <div class="meta">
              <span>${req.matchedActionId ? `关联动作: ${req.matchedActionId}` : '未关联点击/输入事件'}</span>
              <span class="confidence-tag ${confidenceText}">${confidenceValue}</span>
            </div>
            <div>${req.url || 'N/A'}</div>
            <div>${req.statusCode || 'pending'} • ${Math.round(req.duration || 0)}ms</div>
          </div>
        `;
      }).join('');
    }

    function escapeHtml(value) {
      return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    function describeSnapshot(snapshot) {
      if (!snapshot) return 'snapshot';
      const structured = snapshot.structuredDomSummary || snapshot.domSummary;
      const items = Array.isArray(structured && structured.elements) ? structured.elements : Array.isArray(structured) ? structured : [];
      const tokens = [];
      for (const node of items) {
        if (!node || typeof node !== 'object') continue;
        if (node.text) tokens.push(node.text.slice(0, 28));
        if (node.id) tokens.push(`#${node.id}`);
        if (node.name) tokens.push(`[${node.name}]`);
        if (node.type) tokens.push(node.type);
        if (tokens.length >= 4) break;
      }
      if (tokens.length) return tokens.join(' • ');
      return snapshot.summary || snapshot.text || 'snapshot';
    }

    function getUiStructureFromSnapshot(snapshot) {
      if (!snapshot) return null;
      const structured = snapshot.structuredDomSummary || snapshot.domSummary || null;
      if (!structured) return null;
      if (structured.uiStructure) return structured.uiStructure;
      if (structured.page && structured.regions) return structured;
      return null;
    }

    function renderTreeNode(node, depth = 0, diffSet = new Set()) {
      if (!node || typeof node !== 'object') return '';
      const tag = escapeHtml(node.tag || 'node');
      const label = escapeHtml(node.label || node.text || node.semanticName || node.name || 'node');
      const meta = [];
      if (node.id) meta.push(`#${escapeHtml(node.id)}`);
      if (node.name) meta.push(`[name=${escapeHtml(node.name)}]`);
      if (node.type) meta.push(`type:${escapeHtml(node.type)}`);
      if (node.role) meta.push(`role:${escapeHtml(node.role)}`);
      const nodeText = [node.label, node.text, node.semanticName, node.name, node.tag].filter(Boolean).join(' ').toLowerCase();
      const diffState = Array.from(diffSet).some((token) => nodeText.includes(String(token).toLowerCase()))
        ? 'diff-changed'
        : '';
      const children = Array.isArray(node.children) && node.children.length
        ? node.children.map((child) => renderTreeNode(child, depth + 1, diffSet)).join('')
        : '';
      const content = `
        <div class="snapshot-tree-node ${diffState}" style="margin-left: ${depth * 8}px;">
          <div class="snapshot-tree-summary">
            <span class="snapshot-tree-label">${tag}</span>
            <span>${label}</span>
            ${meta.length ? `<span class="snapshot-tree-meta">${escapeHtml(meta.join(' '))}</span>` : ''}
          </div>
          ${children ? `<div class="snapshot-tree-children">${children}</div>` : ''}
        </div>
      `;
      return content;
    }

    function renderSnapshotMarkup(snapshot, index = 0) {
      const structured = snapshot.structuredDomSummary || snapshot.domSummary;
      const items = Array.isArray(structured && structured.elements) ? structured.elements : Array.isArray(structured) ? structured : [];
      const uiStructure = getUiStructureFromSnapshot(snapshot);
      const previousSnapshot = index > 0 ? state.snapshots[index - 1] : null;
      const previousUiStructure = getUiStructureFromSnapshot(previousSnapshot);
      const diffSummary = previousUiStructure && uiStructure ? require('../../../shared/record-correlation.js').buildSnapshotDiffSummary(previousUiStructure, uiStructure) : null;
      const diffTokens = new Set([
        ...(diffSummary ? diffSummary.changedRegions || [] : []),
        ...(diffSummary ? diffSummary.changedComponents || [] : []),
        ...(diffSummary ? diffSummary.changedControls || [] : []),
        ...(diffSummary ? diffSummary.addedRegions || [] : []),
        ...(diffSummary ? diffSummary.addedComponents || [] : []),
        ...(diffSummary ? diffSummary.addedControls || [] : []),
      ].filter(Boolean));

      if (!items.length && !uiStructure) {
        return `<div class="snapshot-preview">${escapeHtml(snapshot.summary || snapshot.text || '暂无 DOM 摘要')}</div>`;
      }

      const regionNames = uiStructure && Array.isArray(uiStructure.regions)
        ? uiStructure.regions.slice(0, 4).map((region) => escapeHtml(region.label || region.type || 'region'))
        : [];
      const componentNames = uiStructure && Array.isArray(uiStructure.components)
        ? uiStructure.components.slice(0, 4).map((component) => escapeHtml(component.semanticName || component.type || 'component'))
        : [];
      const controlNames = uiStructure && Array.isArray(uiStructure.controls)
        ? uiStructure.controls.slice(0, 5).map((control) => escapeHtml(control.label || control.controlType || control.tag || 'control'))
        : [];

      const countsHtml = uiStructure ? `
        <div class="dom-attrs">
          ${uiStructure.counts ? `regions:${uiStructure.counts.regions || 0} / components:${uiStructure.counts.components || 0} / controls:${uiStructure.counts.controls || 0}` : 'structured UI'}
        </div>
      ` : '';

      const structureHtml = uiStructure ? `
        <div class="ui-structure-grid">
          <div class="ui-structure-card">
            <strong>区域</strong>
            <div class="ui-chip-list">
              ${regionNames.length ? regionNames.map((label) => `<span class="ui-chip">${label}</span>`).join('') : '<span class="dom-attrs">n/a</span>'}
            </div>
          </div>
          <div class="ui-structure-card">
            <strong>组件</strong>
            <div class="ui-chip-list">
              ${componentNames.length ? componentNames.map((label) => `<span class="ui-chip">${label}</span>`).join('') : '<span class="dom-attrs">n/a</span>'}
            </div>
          </div>
          <div class="ui-structure-card">
            <strong>交互</strong>
            <div class="ui-chip-list">
              ${controlNames.length ? controlNames.map((label) => `<span class="ui-chip">${label}</span>`).join('') : '<span class="dom-attrs">n/a</span>'}
            </div>
          </div>
        </div>
      ` : '';

      const diffHtml = diffSummary && diffSummary.summary && diffSummary.summary !== '无结构变更'
        ? `
          <div class="snapshot-diff-panel">
            <div class="snapshot-diff-header">状态差异</div>
            <div class="snapshot-diff-list">
              ${(diffSummary.changedRegions || []).slice(0, 3).map((label) => `<span class="snapshot-diff-chip changed">${escapeHtml(label)}</span>`).join('') || ''}
              ${(diffSummary.addedRegions || []).slice(0, 3).map((label) => `<span class="snapshot-diff-chip added">+ ${escapeHtml(label)}</span>`).join('') || ''}
              ${(diffSummary.changedComponents || []).slice(0, 3).map((label) => `<span class="snapshot-diff-chip changed">${escapeHtml(label)}</span>`).join('') || ''}
              ${(diffSummary.addedComponents || []).slice(0, 3).map((label) => `<span class="snapshot-diff-chip added">+ ${escapeHtml(label)}</span>`).join('') || ''}
              ${(diffSummary.changedControls || []).slice(0, 3).map((label) => `<span class="snapshot-diff-chip changed">${escapeHtml(label)}</span>`).join('') || ''}
              ${(diffSummary.addedControls || []).slice(0, 3).map((label) => `<span class="snapshot-diff-chip added">+ ${escapeHtml(label)}</span>`).join('') || ''}
            </div>
          </div>
        `
        : '<div class="snapshot-diff-panel"><div class="snapshot-diff-header">状态差异</div><div class="dom-attrs">无结构变更</div></div>';

      const treeHtml = uiStructure && uiStructure.tree
        ? `<div class="snapshot-tree">${renderTreeNode(uiStructure.tree, 0, diffTokens)}</div>`
        : '';

      const nodes = items.slice(0, 8).map((node) => {
        const tag = node && node.tag ? escapeHtml(node.tag) : 'node';
        const text = node && node.text ? escapeHtml(node.text) : '';
        const attrs = [];
        if (node && node.id) attrs.push(`#${escapeHtml(node.id)}`);
        if (node && node.name) attrs.push(`[name=${escapeHtml(node.name)}]`);
        if (node && node.type) attrs.push(`type:${escapeHtml(node.type)}`);
        if (node && node.role) attrs.push(`role:${escapeHtml(node.role)}`);
        return `
          <div class="dom-node">
            <span class="dom-tag">${tag}</span>
            ${text ? `<span class="dom-text">${text}</span>` : ''}
            ${attrs.length ? `<span class="dom-attrs">${escapeHtml(attrs.join(' '))}</span>` : ''}
          </div>
        `;
      }).join('');

      return `<div class="dom-summary">${countsHtml}${structureHtml}${diffHtml}${treeHtml}${nodes}</div>`;
    }

    function renderSnapshots() {
      const list = container.querySelector('#snapshotList');
      if (!state.snapshots.length) {
        list.innerHTML = '<div class="empty">暂无快照</div>';
        return;
      }

      list.innerHTML = state.snapshots.map((snapshot, index) => `
        <div class="list-item">
          <div class="meta">
            <strong>${snapshot.title || '页面快照'}</strong>
            <span>${new Date(snapshot.timestamp || Date.now()).toLocaleString()}</span>
          </div>
          <div>${snapshot.url || 'N/A'}</div>
          ${renderSnapshotMarkup(snapshot, index)}
        </div>
      `).join('');
    }

    function renderGeneratedScript() {
      const preview = container.querySelector('#generatedScriptPreview');
      const script = state.generatedScript && state.generatedScript.length
        ? state.generatedScript.map((step) => `// step ${step.step}: ${step.description}\n${step.type === 'click' ? `await page.click(${JSON.stringify(step.selector || 'unknown')});` : step.type === 'input' ? `await page.fill(${JSON.stringify(step.selector || 'unknown')}, ${JSON.stringify(step.value || '')});` : `await page.locator(${JSON.stringify(step.selector || 'unknown')}).click();`}${step.relatedApiIds.length ? `\n// linked APIs: ${step.relatedApiIds.join(', ')}` : ''}`).join('\n\n')
        : '暂无脚本';
      preview.textContent = script;
    }

    function refreshUI() {
      setBadge();
      renderSessionList();
      renderActions();
      renderRequests();
      renderGeneratedScript();
      renderSnapshots();
    }

    container.addEventListener('toggle', (event) => {
      const details = event.target.closest('.chain-detail');
      if (!details) return;
      const actionId = details.dataset.actionId;
      if (!actionId) return;

      if (details.open) {
        state.expandedActionIds.add(actionId);
      } else {
        state.expandedActionIds.delete(actionId);
      }
    }, true);

    async function refreshCurrentSession() {
      if (!state.sessionId) return;
      try {
        const result = await window.alienAPI.recordTest.getSession(state.sessionId);
        if (result && Array.isArray(result.actions)) {
          state.actions = result.actions;
          state.requests = result.requests || [];
          state.snapshots = result.snapshots || [];
          state.generatedScript = result.generatedScript || [];
          state.apiChains = result.apiChains || [];
          summaryEl.textContent = `录制中：${result.actions.length} 个动作，${result.requests.length} 个请求，${result.snapshots.length} 个快照，${result.apiChains?.length || 0} 条 API 链路`;
          refreshUI();
        }
      } catch (error) {
        console.warn('[record-test] refreshCurrentSession failed', error);
      }
    }

    const startBtn = container.querySelector('#recordStartBtn');
    const stopBtn = container.querySelector('#recordStopBtn');
    const exportBtn = container.querySelector('#recordExportBtn');
    const copyScriptBtn = container.querySelector('#copyScriptBtn');
    const urlInput = container.querySelector('#recordUrlInput');
    const noteInput = container.querySelector('#recordNoteInput');
    const debounceSelect = container.querySelector('#recordInputDebounceSelect');
    const recordModeSelect = container.querySelector('#recordModeSelect');
    const summaryEl = container.querySelector('#recordSummary');

    async function copyGeneratedScript() {
      const preview = container.querySelector('#generatedScriptPreview');
      const text = preview ? preview.textContent : '';
      if (!text || text.trim() === '暂无脚本') {
        summaryEl.textContent = '当前没有可复制的脚本';
        notify('warning', '当前没有可复制的脚本');
        return;
      }

      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
        } else {
          const helper = document.createElement('textarea');
          helper.value = text;
          helper.setAttribute('readonly', '');
          helper.style.position = 'fixed';
          helper.style.left = '-9999px';
          document.body.appendChild(helper);
          helper.select();
          document.execCommand('copy');
          document.body.removeChild(helper);
        }
        summaryEl.textContent = '脚本已复制到剪贴板';
        notify('success', '脚本已复制到剪贴板');
      } catch (error) {
        summaryEl.textContent = '复制失败：浏览器拒绝了剪贴板访问';
        notify('error', '复制失败：浏览器拒绝了剪贴板访问');
        console.error('[record-test] copy script failed', error);
      }
    }

    copyScriptBtn.addEventListener('click', copyGeneratedScript);

    startBtn.addEventListener('click', async () => {
      const url = urlInput.value || 'https://example.com';
      const note = noteInput.value || 'Manual recording';
      const inputDebounceMs = Number(debounceSelect.value || 250);
      const recordMode = recordModeSelect.value || 'balanced';
      try {
        const result = await window.alienAPI.recordTest.start({ url, note, inputDebounceMs, recordMode });
        state.sessionId = result.sessionId;
        state.running = result.status === 'running';
        state.apiChains = [];
        summaryEl.textContent = `正在录制 ${url} • ${note} • 模式: ${recordMode}`;
        refreshUI();

        const poller = setInterval(async () => {
          if (!state.running) {
            clearInterval(poller);
            return;
          }
          await refreshCurrentSession();
        }, 1200);
      } catch (error) {
        summaryEl.textContent = `启动录制失败: ${error.message}`;
        console.error('[record-test] start failed', error);
      }
    });

    stopBtn.addEventListener('click', async () => {
      if (!state.sessionId) {
        summaryEl.textContent = '当前没有可停止的会话';
        return;
      }

      try {
        const result = await window.alienAPI.recordTest.stop(state.sessionId);
        state.running = false;
        state.actions = result.actions || [];
        state.requests = result.requests || [];
        state.snapshots = result.snapshots || [];
        state.generatedScript = result.generatedScript || [];
        state.apiChains = result.apiChains || [];
        summaryEl.textContent = `会话 ${state.sessionId} 已停止，已记录 ${state.actions.length} 个动作`;
        refreshUI();
      } catch (error) {
        summaryEl.textContent = `停止录制失败: ${error.message}`;
        console.error('[record-test] stop failed', error);
      }
    });

    exportBtn.addEventListener('click', async () => {
      if (!state.sessionId) {
        summaryEl.textContent = '当前没有会话可导出';
        return;
      }

      try {
        const mode = recordModeSelect.value || 'balanced';
        const result = await window.alienAPI.recordTest.export(state.sessionId, { mode });
        summaryEl.textContent = `已导出 ${mode} 模式: ${result.path}`;
      } catch (error) {
        summaryEl.textContent = `导出失败: ${error.message}`;
        console.error('[record-test] export failed', error);
      }
    });

    state.sessions = [
      {
        id: 'demo-session-1',
        name: '示例会话',
        url: 'https://example.com',
        status: 'stopped',
        createdAt: new Date().toISOString(),
      },
    ];

    renderSessionList();
    renderActions();
    renderRequests();
    renderSnapshots();
    setBadge();
    return () => {
      state.running = false;
    };
  },
};
