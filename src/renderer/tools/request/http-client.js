import { notify } from '../../components/toast.js';
import { icon } from '../../components/icons.js';

export async function sendHttpRequest(elements, container) {
  const method = elements.methodSelect.value;
  const url = elements.urlInput.value.trim();

  if (!url) {
    notify('warning', '请输入 URL');
    return;
  }

  // 收集 Headers
  const headers = {};
  elements.headersList.querySelectorAll('.kv-row').forEach(row => {
    const key = row.querySelector('.kv-key').value.trim();
    const value = row.querySelector('.kv-value').value.trim();
    if (key) {
      headers[key] = value;
    }
  });

  // 收集 Params 并构建 URL
  let finalUrl = url;
  const params = [];
  elements.paramsList.querySelectorAll('.kv-row').forEach(row => {
    const key = row.querySelector('.kv-key').value.trim();
    const value = row.querySelector('.kv-value').value.trim();
    if (key) {
      params.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
    }
  });

  if (params.length > 0) {
    const separator = url.includes('?') ? '&' : '?';
    finalUrl = url + separator + params.join('&');
  }

  // 收集 Body
  let body = '';
  if (['POST', 'PUT', 'PATCH'].includes(method)) {
    body = elements.bodyInput.value.trim();
  }

  // 显示加载状态：禁用发送按钮 + 响应区骨架屏
  const responseBody = container.querySelector('#responseBody');
  const responseHeaders = container.querySelector('#responseHeaders');
  const responseMeta = container.querySelector('#responseMeta');

  const skeleton = document.createElement('div');
  skeleton.className = 'response-skeleton';
  skeleton.setAttribute('aria-hidden', 'true');
  skeleton.innerHTML = '<div class="skeleton sk-line"></div><div class="skeleton sk-block"></div><div class="skeleton sk-line short"></div>';
  responseBody.parentNode.insertBefore(skeleton, responseBody);
  responseBody.style.display = 'none';
  responseMeta.textContent = '';
  elements.sendBtn.disabled = true;
  elements.sendBtn.classList.add('is-loading');

  try {
    const result = await window.alienAPI.sendRequest({
      url: finalUrl,
      method: method,
      headers: headers,
      body: body,
    });

    if (!result.success) {
      responseBody.textContent = '请求失败: ' + result.error;
      responseMeta.innerHTML = `<span class="status-error">${icon('alert-triangle', 14)} 错误</span>`;
      return;
    }

    // 显示响应状态
    const statusClass = result.status >= 200 && result.status < 300 ? 'status-success' : 'status-error';
    responseMeta.innerHTML = `
      <span class="${statusClass}">${result.status} ${result.statusText}</span>
      <span class="response-time">${result.duration}ms</span>
    `;

    // 显示响应体
    try {
      const jsonData = JSON.parse(result.data);
      responseBody.textContent = JSON.stringify(jsonData, null, 2);
    } catch (e) {
      responseBody.textContent = result.data;
    }

    // 显示响应头
    if (result.headers && Object.keys(result.headers).length > 0) {
      responseHeaders.textContent = JSON.stringify(result.headers, null, 2);
    } else {
      responseHeaders.textContent = '无响应头数据';
    }

  } catch (error) {
    responseBody.textContent = '请求出错: ' + error.message;
    responseMeta.innerHTML = `<span class="status-error">${icon('alert-triangle', 14)} 错误</span>`;
  } finally {
    skeleton.remove();
    responseBody.style.display = '';
    elements.sendBtn.disabled = false;
    elements.sendBtn.classList.remove('is-loading');
  }
}