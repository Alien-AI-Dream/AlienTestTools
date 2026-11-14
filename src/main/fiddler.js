const fs = require('fs');
const path = require('path');
const { ipcMain } = require('electron');

const DEFAULT_RULES = [
  {
    id: 'rule-user-info',
    name: 'Mock /api/user/info',
    enabled: true,
    matchType: 'contains',
    method: 'GET',
    urlPattern: '/api/user/info',
    statusCode: 200,
    responseHeaders: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Fiddler-Rule': 'rule-user-info',
    },
    responseBody: JSON.stringify({
      code: 0,
      message: 'mocked by fiddler',
      data: {
        id: 1,
        name: 'Alice',
        email: 'alice@example.com',
      },
    }),
    delayMs: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

let rules = cloneRules(DEFAULT_RULES);
let logs = [];
let capturedRequests = [];
let recordingEnabled = true;
let handlersRegistered = false;

function getStoragePath() {
  try {
    const electronApp = require('electron').app;
    if (electronApp && typeof electronApp.getPath === 'function') {
      return path.join(electronApp.getPath('userData'), 'fiddler-rules.json');
    }
  } catch (error) {
    // Ignore and fall back to local workspace file for smoke and dev scripts.
  }

  return path.join(process.cwd(), 'fiddler-rules.json');
}

function cloneRules(nextRules) {
  return (nextRules || []).map((rule) => ({
    ...rule,
    responseHeaders: normalizeHeaders(rule.responseHeaders),
  }));
}

function normalizeHeaders(headers) {
  const result = {};
  if (!headers || typeof headers !== 'object') return result;

  Object.keys(headers).forEach((key) => {
    const value = headers[key];
    if (typeof value === 'string' || typeof value === 'number') {
      result[key] = String(value);
    } else if (Array.isArray(value)) {
      result[key] = value.map((item) => String(item));
    }
  });

  return result;
}

function safeBodyString(body) {
  if (typeof body === 'string') return body;
  if (body === null || body === undefined) return '';

  try {
    return JSON.stringify(body, null, 2);
  } catch (error) {
    return String(body);
  }
}

function getStatusText(statusCode) {
  const map = {
    200: 'OK',
    201: 'Created',
    202: 'Accepted',
    204: 'No Content',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    500: 'Internal Server Error',
  };

  return map[statusCode] || 'OK';
}

function buildRedirectUrl(rule) {
  const headers = normalizeHeaders(rule.responseHeaders);
  const contentType = headers['Content-Type'] || 'application/json; charset=utf-8';
  const body = safeBodyString(rule.responseBody);
  return `data:${contentType},${encodeURIComponent(body)}`;
}

function addLogEntry(payload) {
  const entry = {
    id: `log-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    ...payload,
  };

  logs.unshift(entry);
  logs = logs.slice(0, 200);

  if (recordingEnabled) {
    capturedRequests.unshift({
      ...entry,
      kind: entry.type || 'request',
    });
    capturedRequests = capturedRequests.slice(0, 120);
  }
}

function getStatusLabel(statusCode) {
  const numericCode = Number(statusCode) || 200;
  return `${numericCode} ${getStatusText(numericCode)}`;
}

function findMatchingRule(details) {
  const targetUrl = (details && details.url) ? details.url : '';
  const targetMethod = ((details && details.method) ? details.method : 'GET').toUpperCase();

  return rules.find((rule) => {
    if (!rule.enabled) return false;

    const methodMatches = rule.method === 'ALL' || rule.method.toUpperCase() === targetMethod;
    if (!methodMatches) return false;

    const pattern = (rule.urlPattern || '').trim();
    if (!pattern) return false;

    if (rule.matchType === 'regex') {
      try {
        return new RegExp(pattern).test(targetUrl);
      } catch (error) {
        return false;
      }
    }

    if (rule.matchType === 'exact') {
      return targetUrl === pattern;
    }

    return targetUrl.includes(pattern);
  });
}

function getRules() {
  return cloneRules(rules);
}

function addRule(rule) {
  const safeRule = {
    id: rule.id || `rule-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    name: rule.name || 'Untitled rule',
    enabled: rule.enabled !== false,
    matchType: rule.matchType || 'contains',
    method: (rule.method || 'GET').toUpperCase(),
    urlPattern: rule.urlPattern || '',
    statusCode: Number(rule.statusCode) || 200,
    responseHeaders: normalizeHeaders(rule.responseHeaders || { 'Content-Type': 'application/json; charset=utf-8' }),
    responseBody: safeBodyString(rule.responseBody || ''),
    delayMs: Number(rule.delayMs) || 0,
    createdAt: rule.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  rules.unshift(safeRule);
  return { ...safeRule, responseHeaders: normalizeHeaders(safeRule.responseHeaders) };
}

function updateRule(ruleId, patch) {
  let updated = null;

  rules = rules.map((rule) => {
    if (rule.id !== ruleId) return rule;

    const nextRule = {
      ...rule,
      ...patch,
      responseHeaders: normalizeHeaders((patch && patch.responseHeaders) || rule.responseHeaders),
      responseBody: safeBodyString((patch && patch.responseBody) !== undefined ? patch.responseBody : rule.responseBody),
      method: ((patch && patch.method) || rule.method || 'GET').toUpperCase(),
      updatedAt: new Date().toISOString(),
    };

    updated = nextRule;
    return nextRule;
  });

  return updated;
}

function removeRule(ruleId) {
  const before = rules.length;
  rules = rules.filter((rule) => rule.id !== ruleId);
  return rules.length !== before;
}

function toggleRule(ruleId, enabled) {
  let toggled = null;
  rules = rules.map((rule) => {
    if (rule.id !== ruleId) return rule;
    const nextRule = { ...rule, enabled: !!enabled, updatedAt: new Date().toISOString() };
    toggled = nextRule;
    return nextRule;
  });

  return toggled;
}

function clearLogs() {
  logs = [];
  capturedRequests = [];
  return logs;
}

function getLogs() {
  return logs.slice();
}

function getCapturedRequests() {
  return capturedRequests.slice();
}

function getRecordingState() {
  return {
    enabled: recordingEnabled,
    count: capturedRequests.length,
  };
}

function setRecordingEnabled(enabled) {
  recordingEnabled = !!enabled;
  return getRecordingState();
}

function loadRulesFromDisk() {
  const storagePath = getStoragePath();

  try {
    if (!fs.existsSync(storagePath)) {
      rules = cloneRules(DEFAULT_RULES);
      saveRulesToDisk();
      return getRules();
    }

    const raw = fs.readFileSync(storagePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.length) {
      rules = cloneRules(DEFAULT_RULES);
      saveRulesToDisk();
      return getRules();
    }

    rules = cloneRules(parsed);
    return getRules();
  } catch (error) {
    rules = cloneRules(DEFAULT_RULES);
    return getRules();
  }
}

function saveRulesToDisk() {
  const storagePath = getStoragePath();
  const nextRules = cloneRules(rules);

  try {
    fs.writeFileSync(storagePath, JSON.stringify(nextRules, null, 2), 'utf8');
    return { success: true, data: nextRules };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

function importRulesFromPayload(payload) {
  const nextRules = Array.isArray(payload)
    ? payload
    : (payload && Array.isArray(payload.rules) ? payload.rules : null);

  if (!nextRules) {
    throw new Error('Invalid rules payload: expected JSON array.');
  }

  rules = cloneRules(nextRules);
  const result = saveRulesToDisk();
  if (!result.success) {
    throw new Error(result.error || 'Failed to save imported rules.');
  }

  return getRules();
}

function exportRulesToJson() {
  return {
    success: true,
    data: JSON.stringify(getRules(), null, 2),
  };
}

function registerIpcHandlers() {
  if (handlersRegistered) return;
  handlersRegistered = true;

  ipcMain.handle('fiddler:getRules', async () => ({ success: true, data: getRules() }));

  ipcMain.handle('fiddler:addRule', async (event, rule) => {
    try {
      const created = addRule(rule || {});
      return { success: true, data: created };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('fiddler:updateRule', async (event, ruleId, patch) => {
    try {
      const updated = updateRule(ruleId, patch || {});
      return { success: true, data: updated };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('fiddler:removeRule', async (event, ruleId) => {
    try {
      return { success: true, data: removeRule(ruleId) };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('fiddler:toggleRule', async (event, ruleId, enabled) => {
    try {
      const toggled = toggleRule(ruleId, enabled);
      return { success: true, data: toggled };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('fiddler:getLogs', async () => ({ success: true, data: getLogs() }));

  ipcMain.handle('fiddler:clearLogs', async () => ({ success: true, data: clearLogs() }));

  ipcMain.handle('fiddler:saveRules', async () => {
    try {
      return saveRulesToDisk();
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('fiddler:loadRules', async () => {
    try {
      return { success: true, data: loadRulesFromDisk() };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('fiddler:exportRules', async () => {
    try {
      return exportRulesToJson();
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('fiddler:importRules', async (event, payload) => {
    try {
      return { success: true, data: importRulesFromPayload(payload) };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('fiddler:toggleRecording', async (event, enabled) => {
    try {
      return { success: true, data: setRecordingEnabled(enabled) };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('fiddler:getRecordingState', async () => ({ success: true, data: getRecordingState() }));

  ipcMain.handle('fiddler:getRecordedRequests', async () => ({ success: true, data: getCapturedRequests() }));
}

function setupFiddler(browserWindow) {
  if (!browserWindow || !browserWindow.webContents || !browserWindow.webContents.session) {
    return;
  }

  rules = loadRulesFromDisk();
  registerIpcHandlers();

  const session = browserWindow.webContents.session;

  session.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
    const matchedRule = findMatchingRule(details);

    if (!matchedRule) {
      addLogEntry({
        type: 'request-pass',
        ruleId: null,
        ruleName: 'no match',
        method: (details.method || 'GET').toUpperCase(),
        url: details.url,
        statusCode: null,
        matched: false,
      });
      callback({});
      return;
    }

    const redirectUrl = buildRedirectUrl(matchedRule);

    addLogEntry({
      type: 'request-hit',
      ruleId: matchedRule.id,
      ruleName: matchedRule.name,
      method: (details.method || 'GET').toUpperCase(),
      url: details.url,
      statusCode: matchedRule.statusCode,
      matched: true,
      mockedBody: matchedRule.responseBody,
      statusLabel: getStatusLabel(matchedRule.statusCode),
    });

    try {
      callback({ redirectURL: redirectUrl });
    } catch (error) {
      console.error('[fiddler] onBeforeRequest callback error:', error);
      callback({});
    }
  });

  session.webRequest.onHeadersReceived({ urls: ['<all_urls>'] }, (details, callback) => {
    const matchedRule = findMatchingRule(details);

    if (!matchedRule) {
      callback({ responseHeaders: details.responseHeaders || {} });
      return;
    }

    const nextHeaders = normalizeHeaders(matchedRule.responseHeaders);
    const responseHeaders = { ...(details.responseHeaders || {}) };

    Object.keys(nextHeaders).forEach((key) => {
      responseHeaders[key] = Array.isArray(nextHeaders[key]) ? nextHeaders[key] : [String(nextHeaders[key])];
    });

    callback({
      cancel: false,
      responseHeaders,
      statusLine: `HTTP/1.1 ${matchedRule.statusCode} ${getStatusText(matchedRule.statusCode)}`,
    });
  });
}

module.exports = {
  setupFiddler,
  getRules,
  addRule,
  updateRule,
  removeRule,
  toggleRule,
  getLogs,
  clearLogs,
  getCapturedRequests,
  getRecordingState,
  setRecordingEnabled,
  loadRulesFromDisk,
  saveRulesToDisk,
  importRulesFromPayload,
  exportRulesToJson,
  findMatchingRule,
  buildRedirectUrl,
};
