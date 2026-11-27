const { contextBridge, ipcRenderer } = require('electron');
const fs = require('fs');
const path = require('path');
const { installFetchInterceptor, matchFiddlerRule, normalizeJsonBody } = require('./shared/fiddler-runtime.js');
const { buildCodeDiff } = require('./shared/code-diff.js');

// 写入日志文件以便调试（仅开发环境；打包后不再向 cwd 写日志）
const isDev = Boolean(process.defaultApp);
const logPath = path.join(process.cwd(), 'preload-debug.log');
function log(msg) {
  if (!isDev) return;
  try {
    fs.appendFileSync(logPath, `${new Date().toISOString()} ${msg}\n`);
  } catch (e) {
    console.error('Failed to write log:', e);
  }
}

log('[preload] Starting preload script...');
log(`[preload] process.type: ${process.type}`);
log(`[preload] electron version: ${process.versions.electron}`);

// 解析 JSON 错误位置
function parseJSONError(err, jsonStr) {
  const lines = jsonStr.split('\n');

  // 尝试从错误信息中提取位置 "at position 123"
  const posMatch = err.message.match(/position (\d+)/);
  if (posMatch) {
    const position = parseInt(posMatch[1]);
    let currentPos = 0;

    for (let i = 0; i < lines.length; i++) {
      const lineLength = lines[i].length + 1; // +1 for \n
      if (currentPos + lineLength > position) {
        const column = position - currentPos;
        return {
          errorLine: i + 1,
          errorColumn: column + 1,
          errorContext: getErrorContext(lines, i, column)
        };
      }
      currentPos += lineLength;
    }
  }

  return { errorLine: null, errorColumn: null, errorContext: null };
}

// 获取错误上下文（前后 2 行）
function getErrorContext(lines, errorLineIndex, errorColumn) {
  const start = Math.max(0, errorLineIndex - 2);
  const end = Math.min(lines.length, errorLineIndex + 3);
  const contextLines = [];

  for (let i = start; i < end; i++) {
    const lineNum = i + 1;
    const isErrorLine = i === errorLineIndex;
    contextLines.push({
      lineNum,
      content: lines[i],
      isError: isErrorLine,
      errorColumn: isErrorLine ? errorColumn : null
    });
  }

  return contextLines;
}

try {
  log('[preload] Exposing alienAPI...');

  const runtimeLogs = [];
  let runtimeRules = [];

  const runtime = installFetchInterceptor(window, {
    getRules: async () => {
      try {
        const result = await ipcRenderer.invoke('fiddler:getRules');
        if (result && result.success) {
          runtimeRules = Array.isArray(result.data) ? result.data : [];
        }
      } catch (error) {
        log(`[preload] refreshFiddlerRules failed: ${error.message}`);
      }
      return runtimeRules;
    },
    onLog: (entry) => {
      runtimeLogs.unshift({
        id: `runtime-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        timestamp: new Date().toISOString(),
        ...entry,
      });
      window.__FIDDLER_RUNTIME_LOGS__ = runtimeLogs.slice(0, 50);
      window.dispatchEvent(new CustomEvent('fiddler:runtime-log', { detail: entry }));
    },
  });

  runtime.refreshRules().catch((error) => {
    log(`[preload] initial refresh failed: ${error && error.message ? error.message : String(error)}`);
  });

  window.__FIDDLER_RUNTIME_LOGS__ = runtimeLogs;

  contextBridge.exposeInMainWorld('alienAPI', {
    recordTest: {
      start: async ({ url, note, recordMode, inputDebounceMs } = {}) => ipcRenderer.invoke('record-test:start', { url, note, recordMode, inputDebounceMs }),
      stop: async (sessionId) => ipcRenderer.invoke('record-test:stop', { sessionId }),
      getSession: async (sessionId) => ipcRenderer.invoke('record-test:getSession', { sessionId }),
      export: async (sessionId, options = {}) => ipcRenderer.invoke('record-test:export', { sessionId, ...(options || {}) }),
    },

    fiddler: {
      getRules: async () => ipcRenderer.invoke('fiddler:getRules'),
      addRule: async (rule) => ipcRenderer.invoke('fiddler:addRule', rule),
      updateRule: async (ruleId, patch) => ipcRenderer.invoke('fiddler:updateRule', ruleId, patch),
      removeRule: async (ruleId) => ipcRenderer.invoke('fiddler:removeRule', ruleId),
      toggleRule: async (ruleId, enabled) => ipcRenderer.invoke('fiddler:toggleRule', ruleId, enabled),
      getLogs: async () => ipcRenderer.invoke('fiddler:getLogs'),
      clearLogs: async () => ipcRenderer.invoke('fiddler:clearLogs'),
      saveRules: async () => ipcRenderer.invoke('fiddler:saveRules'),
      loadRules: async () => ipcRenderer.invoke('fiddler:loadRules'),
      exportRules: async () => ipcRenderer.invoke('fiddler:exportRules'),
      importRules: async (payload) => ipcRenderer.invoke('fiddler:importRules', payload),
      toggleRecording: async (enabled) => ipcRenderer.invoke('fiddler:toggleRecording', enabled),
      getRecordingState: async () => ipcRenderer.invoke('fiddler:getRecordingState'),
      getRecordedRequests: async () => ipcRenderer.invoke('fiddler:getRecordedRequests'),
    },

    formatJSON: (jsonStr) => {
      log('[preload] formatJSON called');
      try {
        const obj = JSON.parse(jsonStr);
        return { success: true, result: JSON.stringify(obj, null, 2) };
      } catch (err) {
        const errorInfo = parseJSONError(err, jsonStr);
        return { success: false, error: err.message, ...errorInfo };
      }
    },

    minifyJSON: (jsonStr) => {
      log('[preload] minifyJSON called');
      try {
        const obj = JSON.parse(jsonStr);
        return { success: true, result: JSON.stringify(obj) };
      } catch (err) {
        const errorInfo = parseJSONError(err, jsonStr);
        return { success: false, error: err.message, ...errorInfo };
      }
    },

    validateJSON: (jsonStr) => {
      log('[preload] validateJSON called');
      try {
        JSON.parse(jsonStr);
        return { success: true, message: 'JSON 格式正确' };
      } catch (err) {
        const errorInfo = parseJSONError(err, jsonStr);
        return { success: false, error: err.message, ...errorInfo };
      }
    },

    textDiff: (left, right) => {
      log('[preload] textDiff called');
      try {
        const diff = require('diff');
        const changes = diff.diffLines(left, right);
        return { success: true, changes };
      } catch (err) {
        return { success: false, error: err.message };
      }
    },

    treeDiff: (left, right) => {
      log('[preload] treeDiff called');
      try {
        const jsondiffpatch = require('jsondiffpatch');
        const differ = jsondiffpatch.create();

        const leftObj = JSON.parse(left);
        const rightObj = JSON.parse(right);
        const delta = differ.diff(leftObj, rightObj);

        return { success: true, delta: delta || {} };
      } catch (err) {
        return { success: false, error: err.message };
      }
    },

    stringDiff: (left, right, mode = 'words') => {
      log(`[preload] stringDiff called with mode: ${mode}`);
      try {
        const diff = require('diff');
        let changes;

        if (mode === 'chars') {
          changes = diff.diffChars(left, right);
        } else if (mode === 'words') {
          changes = diff.diffWords(left, right);
        } else {
          changes = diff.diffWordsWithSpace(left, right);
        }

        return { success: true, changes };
      } catch (err) {
        return { success: false, error: err.message };
      }
    },

    codeDiff: (left, right, options = {}) => {
      log('[preload] codeDiff called');
      try {
        return { success: true, ...buildCodeDiff(left, right, options) };
      } catch (err) {
        return { success: false, error: err.message };
      }
    },

    // HTTP 请求
    sendRequest: async (config) => {
      log('[preload] sendRequest called');
      const https = require('https');
      const http = require('http');
      const { URL } = require('url');

      return new Promise((resolve) => {
        try {
          const url = new URL(config.url);
          const isHttps = url.protocol === 'https:';
          const lib = isHttps ? https : http;

          const options = {
            hostname: url.hostname,
            port: url.port || (isHttps ? 443 : 80),
            path: url.pathname + url.search,
            method: config.method || 'GET',
            headers: config.headers || {},
          };

          const startTime = Date.now();
          const req = lib.request(options, (res) => {
            let data = '';

            res.on('data', (chunk) => {
              data += chunk;
            });

            res.on('end', () => {
              const duration = Date.now() - startTime;
              resolve({
                success: true,
                status: res.statusCode,
                statusText: res.statusMessage,
                headers: res.headers,
                data: data,
                duration: duration,
              });
            });
          });

          req.on('error', (error) => {
            resolve({
              success: false,
              error: error.message,
            });
          });

          if (config.body) {
            req.write(config.body);
          }

          req.end();
        } catch (error) {
          resolve({
            success: false,
            error: error.message,
          });
        }
      });
    },

    // 解析 curl 命令
    parseCurl: (curlCommand) => {
      log('[preload] parseCurl called');
      try {
        const result = {
          url: '',
          method: 'GET',
          headers: {},
          body: '',
        };

        // 移除开头的 curl 和换行符
        let cmd = curlCommand.trim().replace(/^curl\s+/i, '').replace(/\\\n/g, ' ');

        // 提取 URL - 支持多种格式
        const urlPatterns = [
          /'(https?:\/\/[^']+)'/,           // 单引号包裹
          /"(https?:\/\/[^"]+)"/,           // 双引号包裹
          /(https?:\/\/[^\s\\]+)/,          // 无引号
        ];

        for (const pattern of urlPatterns) {
          const urlMatch = cmd.match(pattern);
          if (urlMatch) {
            result.url = urlMatch[1];
            break;
          }
        }

        // 提取方法
        const methodMatch = cmd.match(/-X\s+['"]?(\w+)['"]?/i);
        if (methodMatch) {
          result.method = methodMatch[1].toUpperCase();
        }

        // 提取 Headers
        const headerRegex = /-H\s+['"]([^'"]+)['"]/gi;
        let headerMatch;
        while ((headerMatch = headerRegex.exec(cmd)) !== null) {
          const header = headerMatch[1];
          const colonIndex = header.indexOf(':');
          if (colonIndex > -1) {
            const key = header.substring(0, colonIndex).trim();
            const value = header.substring(colonIndex + 1).trim();
            result.headers[key] = value;
          }
        }

        // 提取 Body (--data, --data-raw, --data-binary, -d)
        // 支持单引号、双引号、以及 $'...' 格式
        const bodyPatterns = [
          /(?:--data-raw|--data-binary|--data|-d)\s+\$'([^']*)'/s,  // $'...' 格式
          /(?:--data-raw|--data-binary|--data|-d)\s+"([^"]*)"/s,    // "..." 格式
          /(?:--data-raw|--data-binary|--data|-d)\s+'([^']*)'/s,    // '...' 格式
          /(?:--data-raw|--data-binary|--data|-d)\s+([^\s]+)/,      // 无引号格式
        ];

        for (const pattern of bodyPatterns) {
          const bodyMatch = cmd.match(pattern);
          if (bodyMatch) {
            result.body = bodyMatch[1]
              .replace(/\\n/g, '\n')      // 处理 \n
              .replace(/\\t/g, '\t')      // 处理 \t
              .replace(/\\"/g, '"')       // 处理 \"
              .replace(/\\'/g, "'")       // 处理 \'
              .replace(/\\\\/g, '\\');    // 处理 \\
            break;
          }
        }

        return { success: true, ...result };
      } catch (error) {
        return { success: false, error: error.message };
      }
    },
  });

  log('[preload] alienAPI exposed successfully!');
} catch (err) {
  log(`[preload] ERROR: ${err.message}`);
  log(`[preload] Stack: ${err.stack}`);
}
