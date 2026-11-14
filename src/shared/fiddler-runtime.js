function normalizeJsonBody(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch (error) {
    return String(value);
  }
}

function matchFiddlerRule(rules, url, method) {
  const safeUrl = String(url || '');
  const safeMethod = String(method || 'GET').toUpperCase();

  return (rules || []).find((rule) => {
    if (!rule || !rule.enabled) return false;
    if (rule.method && rule.method !== 'ALL' && String(rule.method).toUpperCase() !== safeMethod) return false;

    const pattern = String(rule.urlPattern || '').trim();
    if (!pattern) return false;

    if (rule.matchType === 'regex') {
      try {
        return new RegExp(pattern).test(safeUrl);
      } catch (error) {
        return false;
      }
    }

    if (rule.matchType === 'exact') {
      return safeUrl === pattern;
    }

    return safeUrl.includes(pattern);
  });
}

function createMockResponse(rule) {
  const statusCode = Number(rule.statusCode) || 200;
  const responseHeaders = rule.responseHeaders || { 'Content-Type': 'application/json; charset=utf-8' };
  const bodyText = normalizeJsonBody(rule.responseBody || '');
  const headers = new Headers();

  Object.keys(responseHeaders).forEach((key) => {
    const value = responseHeaders[key];
    if (Array.isArray(value)) {
      headers.set(key, value.join(', '));
    } else if (value !== undefined && value !== null) {
      headers.set(key, String(value));
    }
  });

  return new Response(bodyText, {
    status: statusCode,
    statusText: 'OK',
    headers,
  });
}

function installFetchInterceptor(windowRef, options) {
  const { getRules, onLog } = options || {};
  const runtimeState = {
    installed: false,
    rules: [],
    logs: [],
  };

  function refreshRules() {
    if (typeof getRules !== 'function') return Promise.resolve(runtimeState.rules);
    return Promise.resolve(getRules()).then((rules) => {
      runtimeState.rules = Array.isArray(rules) ? rules : [];
      return runtimeState.rules;
    });
  }

  function pushLog(entry) {
    if (typeof onLog === 'function') {
      onLog({
        id: `runtime-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        timestamp: new Date().toISOString(),
        ...entry,
      });
    }
  }

  if (runtimeState.installed) return { refreshRules, pushLog, state: runtimeState };

  const originalFetch = windowRef.fetch && windowRef.fetch.bind(windowRef);
  if (originalFetch) {
    windowRef.fetch = async (...args) => {
      const input = args[0];
      const init = args[1] || {};
      const url = typeof input === 'string' ? input : (input && input.url) ? input.url : '';
      const method = String(init.method || (input && input.method) || 'GET').toUpperCase();
      const matchedRule = matchFiddlerRule(runtimeState.rules, url, method);

      if (matchedRule) {
        pushLog({
          type: 'fetch-mock',
          ruleId: matchedRule.id,
          ruleName: matchedRule.name,
          method,
          url,
          statusCode: Number(matchedRule.statusCode) || 200,
          matched: true,
          mockedBody: normalizeJsonBody(matchedRule.responseBody || ''),
        });
        return createMockResponse(matchedRule);
      }

      return originalFetch(...args);
    };
  }

  const originalXhrOpen = windowRef.XMLHttpRequest && windowRef.XMLHttpRequest.prototype.open;
  const originalXhrSend = windowRef.XMLHttpRequest && windowRef.XMLHttpRequest.prototype.send;

  if (windowRef.XMLHttpRequest) {
    windowRef.XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      this.__fiddlerMethod = String(method || 'GET').toUpperCase();
      this.__fiddlerUrl = String(url || '');
      return originalXhrOpen.call(this, method, url, ...rest);
    };

    windowRef.XMLHttpRequest.prototype.send = function (body) {
      const url = this.__fiddlerUrl || '';
      const method = this.__fiddlerMethod || 'GET';
      const matchedRule = matchFiddlerRule(runtimeState.rules, url, method);

      if (!matchedRule) {
        return originalXhrSend.call(this, body);
      }

      const payload = normalizeJsonBody(matchedRule.responseBody || '');
      const statusCode = Number(matchedRule.statusCode) || 200;
      const headers = matchedRule.responseHeaders || { 'Content-Type': 'application/json; charset=utf-8' };
      const responseHeadersText = Object.keys(headers)
        .map((key) => `${key}: ${Array.isArray(headers[key]) ? headers[key].join(', ') : headers[key]}`)
        .join('\r\n');

      pushLog({
        type: 'xhr-mock',
        ruleId: matchedRule.id,
        ruleName: matchedRule.name,
        method,
        url,
        statusCode,
        matched: true,
        mockedBody: payload,
      });

      this.readyState = 4;
      this.status = statusCode;
      this.statusText = 'OK';
      this.response = payload;
      this.responseText = payload;
      this.responseURL = url;
      this.getAllResponseHeaders = () => responseHeadersText;
      this.getResponseHeader = (headerName) => {
        const key = String(headerName).toLowerCase();
        const values = Object.keys(headers).find((item) => item.toLowerCase() === key);
        if (!values) return null;
        const value = headers[values];
        return Array.isArray(value) ? value.join(', ') : String(value);
      };

      this.onreadystatechange && this.onreadystatechange();
      if (typeof this.onload === 'function') {
        this.onload(new ProgressEvent('load'));
      }
      return undefined;
    };
  }

  runtimeState.installed = true;
  return { refreshRules, pushLog, state: runtimeState };
}

module.exports = {
  normalizeJsonBody,
  matchFiddlerRule,
  createMockResponse,
  installFetchInterceptor,
};
