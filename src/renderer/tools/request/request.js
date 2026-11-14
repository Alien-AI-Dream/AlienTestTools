import { sendHttpRequest } from './http-client.js';
import { notify } from '../../components/toast.js';
import { icon } from '../../components/icons.js';

export function mount(container) {
  container.innerHTML = `
    <div class="request-tool">
      <div class="tool-header">
        <span class="tool-icon">${icon('globe', 22)}</span>
        <div class="tool-title-wrap">
          <h2>Request</h2>
          <div class="tool-subtitle">HTTP 请求调试 · cURL 导入</div>
        </div>
      </div>
      <div class="curl-section">
        <div class="section-header">
          <h3>快速导入</h3>
        </div>
        <div class="curl-input-row">
          <textarea id="curlInput" placeholder="粘贴 cURL 命令 (Copy as cURL bash)..." rows="3"></textarea>
          <div class="curl-actions">
            <button class="btn-primary" id="parseCurlBtn">解析 cURL</button>
            <button class="btn-secondary" id="clearRequestBtn">清空</button>
          </div>
        </div>
      </div>

      <div class="request-section">
        <div class="section-header">
          <h3>请求配置</h3>
        </div>

        <div class="method-url-row">
          <select id="methodSelect" class="method-select">
            <option value="GET">GET</option>
            <option value="POST">POST</option>
            <option value="PUT">PUT</option>
            <option value="PATCH">PATCH</option>
            <option value="DELETE">DELETE</option>
          </select>
          <input type="text" id="urlInput" placeholder="https://api.example.com/endpoint" class="url-input" />
          <button class="btn-primary" id="sendBtn">发送请求</button>
        </div>

        <!-- Headers 区域 -->
        <div class="collapsible-section">
          <button class="collapse-header" id="headersCollapseBtn">
            <span class="collapse-icon rotated">${icon('chevron-down', 14)}</span>
            <span class="collapse-title">Headers</span>
            <span class="collapse-count" id="headersCount">(0)</span>
          </button>
          <div class="collapsible-content collapsed" id="headersContent">
            <div class="headers-list" id="headersList"></div>
            <button class="btn-secondary btn-sm" id="addHeaderBtn">+ 添加 Header</button>
          </div>
        </div>

        <!-- Params 区域 -->
        <div class="collapsible-section">
          <button class="collapse-header" id="paramsCollapseBtn">
            <span class="collapse-icon rotated">${icon('chevron-down', 14)}</span>
            <span class="collapse-title">Query Parameters</span>
            <span class="collapse-count" id="paramsCount">(0)</span>
          </button>
          <div class="collapsible-content collapsed" id="paramsContent">
            <div class="params-list" id="paramsList"></div>
            <button class="btn-secondary btn-sm" id="addParamBtn">+ 添加参数</button>
          </div>
        </div>

        <!-- Body 区域 -->
        <div class="collapsible-section">
          <button class="collapse-header" id="bodyCollapseBtn">
            <span class="collapse-icon rotated">${icon('chevron-down', 14)}</span>
            <span class="collapse-title">Request Body</span>
          </button>
          <div class="collapsible-content collapsed" id="bodyContent">
            <textarea id="bodyInput" class="body-input" placeholder='{"key": "value"}' rows="8"></textarea>
          </div>
        </div>
      </div>

      <div class="response-section">
        <div class="section-header">
          <h3>响应</h3>
          <div class="response-meta" id="responseMeta"></div>
        </div>
        <div class="response-tabs">
          <button class="response-tab-btn active" data-tab="response-body">Body</button>
          <button class="response-tab-btn" data-tab="response-headers">Headers</button>
        </div>
        <div class="response-tab-content active" id="responseBodyTab">
          <pre id="responseBody" class="response-body"></pre>
        </div>
        <div class="response-tab-content" id="responseHeadersTab">
          <pre id="responseHeaders" class="response-headers"></pre>
        </div>
      </div>
    </div>
  `;

  // 获取所有元素
  const elements = {
    curlInput: container.querySelector('#curlInput'),
    parseCurlBtn: container.querySelector('#parseCurlBtn'),
    clearRequestBtn: container.querySelector('#clearRequestBtn'),
    methodSelect: container.querySelector('#methodSelect'),
    urlInput: container.querySelector('#urlInput'),
    sendBtn: container.querySelector('#sendBtn'),
    bodyInput: container.querySelector('#bodyInput'),
    headersList: container.querySelector('#headersList'),
    paramsList: container.querySelector('#paramsList'),
    addHeaderBtn: container.querySelector('#addHeaderBtn'),
    addParamBtn: container.querySelector('#addParamBtn'),
    responseBody: container.querySelector('#responseBody'),
    responseHeaders: container.querySelector('#responseHeaders'),
    responseMeta: container.querySelector('#responseMeta'),
  };

  // 折叠功能
  setupCollapsible(container, 'headersCollapseBtn', 'headersContent');
  setupCollapsible(container, 'paramsCollapseBtn', 'paramsContent');
  setupCollapsible(container, 'bodyCollapseBtn', 'bodyContent');

  // 响应标签页切换
  container.querySelectorAll('.response-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      container.querySelectorAll('.response-tab-btn').forEach(b => b.classList.remove('active'));
      container.querySelectorAll('.response-tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      container.querySelector(`#${tab.replace('response-', 'response')}Tab`).classList.add('active');
    });
  });

  // 解析 cURL
  elements.parseCurlBtn.addEventListener('click', () => {
    const curl = elements.curlInput.value.trim();
    if (!curl) {
      notify('warning', '请先粘贴 cURL 命令');
      return;
    }
    parseAndLoadCurl(curl, elements, container);
  });

  // 发送请求
  elements.sendBtn.addEventListener('click', async () => {
    await sendHttpRequest(elements, container);
  });

  // 清空
  elements.clearRequestBtn.addEventListener('click', () => {
    elements.curlInput.value = '';
    elements.urlInput.value = '';
    elements.bodyInput.value = '';
    elements.methodSelect.value = 'GET';
    elements.headersList.innerHTML = '';
    elements.paramsList.innerHTML = '';
    elements.responseBody.textContent = '';
    elements.responseHeaders.textContent = '';
    elements.responseMeta.textContent = '';
    updateCollapseCounts(container);
  });

  // 添加 Header
  elements.addHeaderBtn.addEventListener('click', () => {
    addHeaderRow(elements.headersList);
    updateCollapseCounts(container);
  });

  // 添加 Param
  elements.addParamBtn.addEventListener('click', () => {
    addParamRow(elements.paramsList);
    updateCollapseCounts(container);
  });

  // 初始化一个默认 Header
  addHeaderRow(elements.headersList, 'Content-Type', 'application/json');
  updateCollapseCounts(container);
}

export function unmount(container) {
  container.innerHTML = '';
}

// 折叠功能设置
function setupCollapsible(container, btnId, contentId) {
  const btn = container.querySelector(`#${btnId}`);
  const content = container.querySelector(`#${contentId}`);
  const icon = btn.querySelector('.collapse-icon');

  btn.addEventListener('click', () => {
    const isCollapsed = content.classList.contains('collapsed');

    if (isCollapsed) {
      content.classList.remove('collapsed');
      icon.classList.remove('rotated');
    } else {
      content.classList.add('collapsed');
      icon.classList.add('rotated');
    }
  });
}

// 更新折叠区域的计数
function updateCollapseCounts(container) {
  const headersCount = container.querySelectorAll('#headersList .kv-row').length;
  const paramsCount = container.querySelectorAll('#paramsList .kv-row').length;

  container.querySelector('#headersCount').textContent = `(${headersCount})`;
  container.querySelector('#paramsCount').textContent = `(${paramsCount})`;
}

function addHeaderRow(container, key = '', value = '') {
  const row = document.createElement('div');
  row.className = 'kv-row';
  row.innerHTML = `
    <input type="text" class="kv-key" placeholder="Key" value="${key}" />
    <input type="text" class="kv-value" placeholder="Value" value="${value}" />
    <button class="btn-remove" title="删除">${icon('x', 14)}</button>
  `;

  row.querySelector('.btn-remove').addEventListener('click', () => {
    row.remove();
    updateCollapseCounts(container.closest('.request-tool'));
  });

  container.appendChild(row);
}

function addParamRow(container, key = '', value = '') {
  const row = document.createElement('div');
  row.className = 'kv-row';
  row.innerHTML = `
    <input type="text" class="kv-key" placeholder="Key" value="${key}" />
    <input type="text" class="kv-value" placeholder="Value" value="${value}" />
    <button class="btn-remove" title="删除">${icon('x', 14)}</button>
  `;

  row.querySelector('.btn-remove').addEventListener('click', () => {
    row.remove();
    updateCollapseCounts(container.closest('.request-tool'));
  });

  container.appendChild(row);
}

async function parseAndLoadCurl(curlCommand, elements, container) {
  const result = await window.alienAPI.parseCurl(curlCommand);

  if (!result.success) {
    notify('error', '解析失败: ' + result.error);
    return;
  }

  // 填充数据
  elements.urlInput.value = result.url || '';
  elements.methodSelect.value = result.method || 'GET';
  elements.bodyInput.value = result.body || '';

  // 清空并填充 Headers
  elements.headersList.innerHTML = '';
  if (result.headers && Object.keys(result.headers).length > 0) {
    Object.entries(result.headers).forEach(([key, value]) => {
      addHeaderRow(elements.headersList, key, value);
    });
  } else {
    addHeaderRow(elements.headersList, 'Content-Type', 'application/json');
  }

  // 解析并填充 Params（从 URL 中提取）
  elements.paramsList.innerHTML = '';
  try {
    const urlObj = new URL(result.url);
    const params = urlObj.searchParams;
    if (params && Array.from(params).length > 0) {
      params.forEach((value, key) => {
        addParamRow(elements.paramsList, key, value);
      });
      // 移除 URL 中的查询参数
      elements.urlInput.value = `${urlObj.origin}${urlObj.pathname}`;
    }
  } catch (e) {
    // URL 解析失败，忽略
  }

  updateCollapseCounts(container);
  notify('success', 'cURL 命令解析成功！');
}
