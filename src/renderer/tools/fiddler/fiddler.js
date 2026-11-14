import { notify } from '../../components/toast.js';
import { icon } from '../../components/icons.js';

export default {
  html: `
    <div class="fiddler-tool">
      <div class="tool-header fiddler-toolbar">
        <span class="tool-icon">${icon('radio', 22)}</span>
        <div class="tool-title-wrap">
          <h2>Fiddler</h2>
          <div class="tool-subtitle">HTTP 捕获 · Mock 规则 · 请求日志</div>
        </div>
        <div class="tool-actions fiddler-toolbar-actions">
          <button id="saveRulesBtn" class="secondary">${icon('save', 15)} 保存</button>
          <button id="importRulesBtn" class="secondary">${icon('upload', 15)} 导入</button>
          <button id="exportRulesBtn" class="secondary">${icon('download', 15)} 导出</button>
          <button id="toggleRecordingBtn" class="secondary">录制中</button>
          <button id="refreshRulesBtn" class="secondary">${icon('refresh', 15)} 刷新</button>
        </div>
      </div>

      <input id="fiddlerImportInput" type="file" accept="application/json" hidden />

      <div class="fiddler-grid">
        <section class="fiddler-panel">
          <h3>规则列表</h3>
          <div id="rulesList" class="rules-list"></div>
        </section>

        <section class="fiddler-panel">
          <h3>新增 / 编辑规则</h3>
          <form id="fiddlerForm" class="fiddler-form">
            <label>
              规则名称
              <input name="name" value="Mock user info" placeholder="例如：Mock user info" />
            </label>

            <div class="row">
              <label>
                启用状态
                <select name="enabled">
                  <option value="true" selected>启用</option>
                  <option value="false">禁用</option>
                </select>
              </label>

              <label>
                匹配方式
                <select name="matchType">
                  <option value="contains" selected>contains</option>
                  <option value="exact">exact</option>
                  <option value="regex">regex</option>
                </select>
              </label>
            </div>

            <div class="row">
              <label>
                Method
                <select name="method">
                  <option value="GET" selected>GET</option>
                  <option value="POST">POST</option>
                  <option value="PUT">PUT</option>
                  <option value="PATCH">PATCH</option>
                  <option value="DELETE">DELETE</option>
                  <option value="ALL">ALL</option>
                </select>
              </label>

              <label>
                状态码
                <input name="statusCode" type="number" value="200" min="100" max="599" />
              </label>
            </div>

            <label>
              URL Pattern
              <input name="urlPattern" value="/api/user/info" placeholder="例如：/api/user/info" />
            </label>

            <label>
              Response Headers (JSON)
              <textarea name="responseHeaders">{"Content-Type":"application/json; charset=utf-8","X-Fiddler-Rule":"rule-user-info"}</textarea>
            </label>

            <label>
              Response Body
              <textarea name="responseBody">{"code":0,"message":"mocked by fiddler","data":{"id":1,"name":"Alice"}}</textarea>
            </label>

            <div class="row">
              <label>
                延迟毫秒
                <input name="delayMs" type="number" value="0" min="0" />
              </label>
              <div></div>
            </div>

            <div class="rule-actions">
              <button type="submit">保存规则</button>
              <button type="button" class="secondary" id="resetRuleBtn">重置</button>
            </div>
          </form>
        </section>
      </div>

      <section class="fiddler-panel">
        <h3>测试请求</h3>
        <div class="test-request-box">
          <input id="testUrlInput" value="https://jsonplaceholder.typicode.com/todos/1" placeholder="https://api.example.com/test" />
          <button id="sendTestRequestBtn" class="test-btn">发送测试请求</button>
        </div>
        <pre id="testOutput" class="test-output">等待测试请求...</pre>
      </section>

      <section class="fiddler-panel">
        <h3>请求日志</h3>
        <div id="logsList" class="logs-list"></div>
      </section>
    </div>
  `,

  mount(container) {
    const rulesList = container.querySelector('#rulesList');
    const logsList = container.querySelector('#logsList');
    const form = container.querySelector('#fiddlerForm');
    const refreshBtn = container.querySelector('#refreshRulesBtn');
    const saveRulesBtn = container.querySelector('#saveRulesBtn');
    const importRulesBtn = container.querySelector('#importRulesBtn');
    const exportRulesBtn = container.querySelector('#exportRulesBtn');
    const toggleRecordingBtn = container.querySelector('#toggleRecordingBtn');
    const importInput = container.querySelector('#fiddlerImportInput');
    const resetRuleBtn = container.querySelector('#resetRuleBtn');
    const sendTestBtn = container.querySelector('#sendTestRequestBtn');
    const testUrlInput = container.querySelector('#testUrlInput');
    const testOutput = container.querySelector('#testOutput');
    let selectedRuleId = null;
    let recordingEnabled = true;

    function renderEmptyState(target, text) {
      target.innerHTML = `<div class="empty-state">${icon('radar', 28)}<span></span></div>`;
      target.querySelector('.empty-state span').textContent = text;
    }

    function parseHeaders(rawText) {
      if (!rawText || !rawText.trim()) return { 'Content-Type': 'application/json; charset=utf-8' };
      try {
        const parsed = JSON.parse(rawText);
        return parsed && typeof parsed === 'object' ? parsed : { 'Content-Type': 'application/json; charset=utf-8' };
      } catch (error) {
        return { 'Content-Type': 'application/json; charset=utf-8' };
      }
    }

    function formatResponseBody(rawBody) {
      if (!rawBody) return '';
      try {
        const parsed = JSON.parse(rawBody);
        return JSON.stringify(parsed, null, 2);
      } catch (error) {
        return rawBody;
      }
    }

    async function refreshRecordingState() {
      try {
        const result = await window.alienAPI.fiddler.getRecordingState();
        if (result && result.success) {
          recordingEnabled = Boolean(result.data && result.data.enabled !== false);
        }
      } catch (error) {
        recordingEnabled = true;
      }

      toggleRecordingBtn.textContent = recordingEnabled ? '录制中' : '已暂停';
      toggleRecordingBtn.classList.toggle('secondary', !recordingEnabled);
    }

    async function loadRules() {
      const result = await window.alienAPI.fiddler.getRules();
      if (!result.success) {
        renderEmptyState(rulesList, '加载规则失败');
        return;
      }

      const rules = result.data || [];
      if (!rules.length) {
        renderEmptyState(rulesList, '暂无规则');
        return;
      }

      rulesList.innerHTML = rules.map((rule) => `
        <div class="rule-item" data-rule-id="${rule.id}">
          <div class="rule-header">
            <strong>${rule.name || 'unnamed rule'}</strong>
            <div class="rule-badges">
              <span class="badge ${rule.enabled ? '' : 'disabled'}">${rule.enabled ? '启用' : '禁用'}</span>
              <span class="badge">${rule.method}</span>
            </div>
          </div>
          <div>${rule.urlPattern}</div>
          <div class="rule-actions">
            <button type="button" data-action="toggle" data-rule-id="${rule.id}" class="secondary">${rule.enabled ? '禁用' : '启用'}</button>
            <button type="button" data-action="edit" data-rule-id="${rule.id}" class="secondary">编辑</button>
            <button type="button" data-action="delete" data-rule-id="${rule.id}" class="secondary">删除</button>
          </div>
        </div>
      `).join('');

      rulesList.querySelectorAll('.rule-item').forEach((card) => {
        card.addEventListener('click', (event) => {
          const target = event.target.closest('[data-action]');
          if (target) return;
          const ruleId = card.dataset.ruleId;
          const currentRule = rules.find((rule) => rule.id === ruleId);
          if (!currentRule) return;
          fillFormFromRule(currentRule);
          selectedRuleId = ruleId;
        });
      });

      rulesList.querySelectorAll('[data-action="toggle"]').forEach((btn) => {
        btn.addEventListener('click', async (event) => {
          event.stopPropagation();
          const ruleId = btn.dataset.ruleId;
          const currentRule = rules.find((rule) => rule.id === ruleId);
          if (!currentRule) return;
          await window.alienAPI.fiddler.toggleRule(ruleId, !currentRule.enabled);
          loadRules();
          loadLogs();
        });
      });

      rulesList.querySelectorAll('[data-action="edit"]').forEach((btn) => {
        btn.addEventListener('click', (event) => {
          event.stopPropagation();
          const ruleId = btn.dataset.ruleId;
          const currentRule = rules.find((rule) => rule.id === ruleId);
          if (!currentRule) return;
          fillFormFromRule(currentRule);
          selectedRuleId = ruleId;
        });
      });

      rulesList.querySelectorAll('[data-action="delete"]').forEach((btn) => {
        btn.addEventListener('click', async (event) => {
          event.stopPropagation();
          const ruleId = btn.dataset.ruleId;
          await window.alienAPI.fiddler.removeRule(ruleId);
          if (selectedRuleId === ruleId) {
            selectedRuleId = null;
            resetForm();
          }
          loadRules();
          loadLogs();
        });
      });
    }

    async function loadLogs() {
      let result = { success: true, data: [] };
      try {
        result = await window.alienAPI.fiddler.getLogs();
      } catch (error) {
        result = { success: false, data: [] };
      }

      const runtimeLogs = Array.isArray(window.__FIDDLER_RUNTIME_LOGS__) ? window.__FIDDLER_RUNTIME_LOGS__ : [];
      const logs = [...runtimeLogs, ...(result && result.success ? (result.data || []) : [])]
        .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))
        .slice(0, 50);

      if (!logs.length) {
        renderEmptyState(logsList, '暂无请求日志');
        return;
      }

      logsList.innerHTML = logs.map((log) => `
        <div class="log-item">
          <div class="log-header">
            <strong>${log.ruleName || 'no match'}</strong>
            <span class="status-indicator ${log.statusCode && log.statusCode >= 400 ? 'error' : ''}">${log.statusCode || 'N/A'}</span>
          </div>
          <div>${(log.method || 'GET')} ${log.url || ''}</div>
          <div>${new Date(log.timestamp).toLocaleString()}</div>
          <div>${log.matched ? '命中规则' : '未命中规则'}</div>
          ${log.mockedBody ? `<div class="log-mock">mock: ${String(log.mockedBody).slice(0, 140)}</div>` : ''}
        </div>
      `).join('');
    }

    function resetForm() {
      form.reset();
      form.elements.name.value = 'Mock user info';
      form.elements.enabled.value = 'true';
      form.elements.matchType.value = 'contains';
      form.elements.method.value = 'GET';
      form.elements.statusCode.value = '200';
      form.elements.urlPattern.value = '/api/user/info';
      form.elements.responseHeaders.value = '{"Content-Type":"application/json; charset=utf-8","X-Fiddler-Rule":"rule-user-info"}';
      form.elements.responseBody.value = '{"code":0,"message":"mocked by fiddler","data":{"id":1,"name":"Alice"}}';
      form.elements.delayMs.value = '0';
      selectedRuleId = null;
    }

    function fillFormFromRule(rule) {
      form.elements.name.value = rule.name || 'Mock user info';
      form.elements.enabled.value = String(Boolean(rule.enabled));
      form.elements.matchType.value = rule.matchType || 'contains';
      form.elements.method.value = (rule.method || 'GET').toUpperCase();
      form.elements.statusCode.value = String(rule.statusCode || 200);
      form.elements.urlPattern.value = rule.urlPattern || '';
      form.elements.responseHeaders.value = JSON.stringify(rule.responseHeaders || { 'Content-Type': 'application/json; charset=utf-8' }, null, 2);
      form.elements.responseBody.value = typeof rule.responseBody === 'string' ? rule.responseBody : JSON.stringify(rule.responseBody || {}, null, 2);
      form.elements.delayMs.value = String(rule.delayMs || 0);
      selectedRuleId = rule.id;
    }

    resetRuleBtn.addEventListener('click', () => {
      resetForm();
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();

      const formData = new FormData(form);
      const payload = {
        name: formData.get('name') || 'Untitled',
        enabled: formData.get('enabled') === 'true',
        matchType: formData.get('matchType') || 'contains',
        method: (formData.get('method') || 'GET').toUpperCase(),
        statusCode: Number(formData.get('statusCode') || 200),
        urlPattern: formData.get('urlPattern') || '',
        responseHeaders: parseHeaders(formData.get('responseHeaders') || ''),
        responseBody: formData.get('responseBody') || '',
        delayMs: Number(formData.get('delayMs') || 0),
      };

      const result = selectedRuleId
        ? await window.alienAPI.fiddler.updateRule(selectedRuleId, payload)
        : await window.alienAPI.fiddler.addRule(payload);

      if (!result.success) {
        notify('error', '保存规则失败: ' + result.error);
        return;
      }

      resetForm();
      loadRules();
      loadLogs();
    });

    sendTestBtn.addEventListener('click', async () => {
      const url = testUrlInput.value.trim();
      if (!url) {
        testOutput.textContent = '请输入要测试的 URL';
        return;
      }

      testOutput.textContent = '正在请求...';

      try {
        const response = await fetch(url, { method: 'GET' });
        const text = await response.text();
        testOutput.textContent = `status: ${response.status}\n\n${formatResponseBody(text) || text}`;
      } catch (error) {
        testOutput.textContent = '请求失败: ' + error.message;
      }
    });

    saveRulesBtn.addEventListener('click', async () => {
      const result = await window.alienAPI.fiddler.saveRules();
      if (!result.success) {
        notify('error', '保存规则失败: ' + result.error);
        return;
      }
      notify('success', '规则已保存到本地文件。');
    });

    importRulesBtn.addEventListener('click', () => {
      importInput.click();
    });

    importInput.addEventListener('change', async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;

      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const result = await window.alienAPI.fiddler.importRules(parsed);
        if (!result.success) {
          notify('error', '导入失败: ' + result.error);
          return;
        }
        notify('success', '规则导入成功。');
        resetForm();
        await loadRules();
        await loadLogs();
      } catch (error) {
        notify('error', '导入失败: ' + error.message);
      } finally {
        importInput.value = '';
      }
    });

    exportRulesBtn.addEventListener('click', async () => {
      const result = await window.alienAPI.fiddler.exportRules();
      if (!result.success) {
        notify('error', '导出失败: ' + result.error);
        return;
      }

      const blob = new Blob([result.data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'fiddler-rules.json';
      anchor.click();
      URL.revokeObjectURL(url);
    });

    toggleRecordingBtn.addEventListener('click', async () => {
      const nextState = !recordingEnabled;
      const result = await window.alienAPI.fiddler.toggleRecording(nextState);
      if (!result.success) {
        notify('error', '切换录制状态失败: ' + result.error);
        return;
      }
      recordingEnabled = Boolean(result.data && result.data.enabled !== false);
      toggleRecordingBtn.textContent = recordingEnabled ? '录制中' : '已暂停';
    });

    refreshBtn.addEventListener('click', async () => {
      refreshBtn.disabled = true;
      refreshBtn.classList.add('is-loading');
      const started = Date.now();
      try {
        await loadRules();
        await loadLogs();
        await refreshRecordingState();
      } finally {
        // 至少展示 300ms，避免快速返回时闪烁
        const wait = Math.max(0, 300 - (Date.now() - started));
        setTimeout(() => {
          refreshBtn.disabled = false;
          refreshBtn.classList.remove('is-loading');
        }, wait);
      }
    });

    window.addEventListener('fiddler:runtime-log', async () => {
      await loadLogs();
    });

    resetForm();
    void (async () => {
      await loadRules();
      await loadLogs();
      await refreshRecordingState();
    })();

    return () => {
      window.removeEventListener('fiddler:runtime-log', () => {});
    };
  },
};
