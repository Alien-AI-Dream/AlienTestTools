import { notify } from '../../components/toast.js';

export async function parseAndLoadCurl(curlCommand, elements) {
  try {
    const result = await window.alienAPI.parseCurl(curlCommand);

    if (!result.success) {
      notify('error', '解析失败: ' + result.error);
      return;
    }

    // 加载 URL
    elements.urlInput.value = result.url;

    // 加载方法
    elements.methodSelect.value = result.method;

    // 加载 Headers
    elements.headersList.innerHTML = '';
    Object.entries(result.headers).forEach(([key, value]) => {
      addHeaderRow(elements.headersList, key, value);
    });

    // 加载 Body
    if (result.body) {
      elements.bodyInput.value = result.body;

      // 尝试格式化 JSON
      try {
        const jsonObj = JSON.parse(result.body);
        elements.bodyInput.value = JSON.stringify(jsonObj, null, 2);
      } catch (e) {
        // 不是 JSON，保持原样
      }
    }

    // 解析 URL 参数
    try {
      const url = new URL(result.url);
      elements.paramsList.innerHTML = '';
      url.searchParams.forEach((value, key) => {
        addParamRow(elements.paramsList, key, value);
      });
    } catch (e) {
      // URL 解析失败，忽略
    }

    notify('success', '解析成功！');
  } catch (error) {
    notify('error', '解析出错: ' + error.message);
  }
}

function addHeaderRow(container, key = '', value = '') {
  const row = document.createElement('div');
  row.className = 'kv-row';
  row.innerHTML = `
    <input type="text" class="kv-key" placeholder="Key" value="${escapeHtml(key)}" />
    <input type="text" class="kv-value" placeholder="Value" value="${escapeHtml(value)}" />
    <button class="btn-danger btn-sm kv-delete">删除</button>
  `;
  row.querySelector('.kv-delete').addEventListener('click', () => row.remove());
  container.appendChild(row);
}

function addParamRow(container, key = '', value = '') {
  const row = document.createElement('div');
  row.className = 'kv-row';
  row.innerHTML = `
    <input type="text" class="kv-key" placeholder="Key" value="${escapeHtml(key)}" />
    <input type="text" class="kv-value" placeholder="Value" value="${escapeHtml(value)}" />
    <button class="btn-danger btn-sm kv-delete">删除</button>
  `;
  row.querySelector('.kv-delete').addEventListener('click', () => row.remove());
  container.appendChild(row);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
