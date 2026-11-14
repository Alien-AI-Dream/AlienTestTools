const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { overrideUserData } = require('./portable');
const { setupFiddler } = require('./fiddler');
const { correlateRequests, buildActionTrace, buildApiChains, buildGeneratedScript, buildScriptSnippet, buildPlaywrightSpec, buildExportBundle, shouldAcceptRecordPayload, mergeRecordPayload, coalesceInputActions } = require('../shared/record-correlation');
const https = require('https');
const http = require('http');

let mainWindow = null;
const recordSessions = new Map();

function safeText(value) {
  if (value === undefined || value === null) return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, 200);
}

function getRecordStorageDir() {
  const baseDir = app && app.getPath ? app.getPath('userData') : process.cwd();
  const dir = path.join(baseDir, 'record-test');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function normalizeRecordMode(mode) {
  const key = String(mode || 'balanced').toLowerCase();
  if (key === 'ultra' || key === 'super-minimal' || key === 'superminimal' || key === 'extreme' || key === 'tiny') return 'ultra';
  if (key === 'minimal' || key === 'min') return 'minimal';
  if (key === 'debug' || key === 'full' || key === 'verbose') return 'debug';
  return 'balanced';
}

function makeRecordSession(sessionId, url, note, inputDebounceMs = 250, recordMode = 'balanced') {
  return {
    id: sessionId,
    url,
    note,
    status: 'running',
    createdAt: new Date().toISOString(),
    inputDebounceMs: Number.isFinite(Number(inputDebounceMs)) ? Math.max(0, Number(inputDebounceMs)) : 250,
    recordMode: normalizeRecordMode(recordMode),
    actions: [],
    requests: [],
    snapshots: [],
    traces: [],
    apiChains: [],
    generatedScript: [],
    script: '',
    playwrightSpec: '',
    window: null,
    poller: null,
  };
}

function updateRecordSession(sessionId, payload) {
  const session = recordSessions.get(sessionId);
  if (!session) return null;

  if (!shouldAcceptRecordPayload(session, payload)) {
    return session;
  }

  const mergedPayload = mergeRecordPayload(session, payload);

  if (payload && Array.isArray(payload.actions)) {
    session.actions = coalesceInputActions(mergedPayload.actions);
  }
  if (payload && Array.isArray(payload.requests)) {
    session.requests = mergedPayload.requests;
  }
  if (payload && Array.isArray(payload.snapshots)) {
    session.snapshots = mergedPayload.snapshots;
  }

  session.requests = correlateRequests(session.actions, session.requests);
  session.traces = buildActionTrace(session.actions, session.requests);
  session.apiChains = buildApiChains(session.actions, session.requests);
  session.generatedScript = buildGeneratedScript(session.actions, session.requests);
  session.script = buildScriptSnippet(session.actions, session.requests);
  session.playwrightSpec = buildPlaywrightSpec(session.actions, session.requests);
  session.lastUpdated = new Date().toISOString();
  if (mainWindow) {
    mainWindow.webContents.send('record-test:updated', {
      sessionId,
      url: session.url,
      note: session.note,
      actions: session.actions,
      requests: session.requests,
      snapshots: session.snapshots,
      traces: session.traces,
      apiChains: session.apiChains,
      generatedScript: session.generatedScript,
      script: session.script,
      playwrightSpec: session.playwrightSpec,
      status: session.status,
    });
  }

  return session;
}

function attachRecordMonitor(session) {
  const sessionId = session.id;
  const recordWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    show: true,
    backgroundColor: '#0A0E14',
    title: `Record Test - ${session.url}`,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  session.window = recordWindow;

  const injectRecordScript = async () => {
    const inputDebounceMs = Number.isFinite(Number(session.inputDebounceMs)) ? Math.max(0, Number(session.inputDebounceMs)) : 250;
    const instrumentScript = [
      '(function() {',
      '  if (window.__alienRecordInstalled__) return;',
      '  const state = { actions: [], requests: [], snapshots: [] };',
      `  const inputDebounceMs = ${inputDebounceMs};`,
      '  const makeId = function(prefix) { return prefix + "-" + Date.now() + "-" + Math.random().toString(16).slice(2, 8); };',
      '  const makeText = function(value) { if (value === undefined || value === null) return ""; return String(value).replace(/\\s+/g, " ").trim().slice(0, 180); };',
      '  const isDynamicDomId = function(value) {',
      '    if (value === undefined || value === null) return false;',
      '    var text = String(value).trim();',
      '    if (!text) return false;',
      '    if (/^(mantine|mui|chakra|radix)[-_][a-z0-9]+$/i.test(text)) return true;',
      '    if (/^[_a-z0-9-]+-[a-z0-9]{5,}$/i.test(text) && /(?:mantine|mui|chakra|radix|__)/i.test(text)) return true;',
      '    return false;',
      '  };',
      '  const sanitizeStableSelector = function(selector, fallbackTag) {',
      '    if (!selector || typeof selector !== "string") return fallbackTag || "button";',
      '    var trimmed = selector.trim();',
      '    if (!trimmed) return fallbackTag || "button";',
      '    var dynamicPattern = /(?:#|\\.)?(?:mantine|mui|chakra|radix)[-_][a-z0-9]+|(?:#|\\.?)(?:[a-z0-9_-]+)-[a-z0-9]{5,}/i;',
      '    if (!dynamicPattern.test(trimmed)) return trimmed;',
      '    var fallback = fallbackTag && typeof fallbackTag === "string" ? fallbackTag.toLowerCase() : "button";',
      '    var sanitized = trimmed',
      '      .replace(/#(?:mantine|mui|chakra|radix)[-_][a-z0-9]+/gi, "")',
      '      .replace(/(?:^|[\\s>+~])(?:[a-z0-9_-]+)-[a-z0-9]{5,}(?=[\\s>+~]|$)/gi, "$1")',
      '      .replace(/\\s+/g, " ")',
      '      .replace(/\\s*([>+~])\\s*/g, "$1")',
      '      .trim();',
      '    if (!sanitized || sanitized === "#" || sanitized === ".") return fallback;',
      '    if (sanitized.startsWith("#") || sanitized.startsWith(".")) return fallback;',
      '    return sanitized;',
      '  };',
      '  const buildStableFallbackSelector = function(el) {',
      '    if (!el || el === document) return "document";',
      '    var tag = (el.tagName || "div").toLowerCase();',
      '    var attrs = [',
      '      ["data-testid", el.getAttribute && el.getAttribute("data-testid")],',
      '      ["name", el.name],',
      '      ["role", el.getAttribute && el.getAttribute("role")],',
      '      ["aria-label", el.getAttribute && el.getAttribute("aria-label")],',
      '      ["placeholder", el.getAttribute && el.getAttribute("placeholder")],',
      '      ["id", el.id && !isDynamicDomId(el.id) ? el.id : null]',
      '    ];',
      '    for (var i = 0; i < attrs.length; i += 1) {',
      '      var key = attrs[i][0];',
      '      var value = attrs[i][1];',
      '      if (!value && value !== 0) continue;',
      '      var text = String(value).trim();',
      '      if (!text) continue;',
      '      if (key === "id") return sanitizeStableSelector("#" + text, tag);',
      '      if (key === "data-testid") return sanitizeStableSelector("[data-testid=\\"" + text + "\\"]", tag);',
      '      if (key === "name") return sanitizeStableSelector(tag + "[name=\\"" + text + "\\"]", tag);',
      '      if (key === "role") return sanitizeStableSelector(tag + "[role=\\"" + text + "\\"]", tag);',
      '      if (key === "aria-label") return sanitizeStableSelector(tag + "[aria-label=\\"" + text + "\\"]", tag);',
      '      if (key === "placeholder") return sanitizeStableSelector(tag + "[placeholder=\\"" + text + "\\"]", tag);',
      '    }',
      '    if (el.parentElement) {',
      '      var parentSelector = buildStableFallbackSelector(el.parentElement);',
      '      if (parentSelector && parentSelector !== "unknown" && parentSelector !== tag) {',
      '        var index = Array.prototype.indexOf.call(el.parentElement.children, el);',
      '        if (index >= 0) {',
      '          return parentSelector + " > " + tag + ":nth-child(" + (index + 1) + ")";',
      '        }',
      '      }',
      '    }',
      '    return tag;',
      '  };',
            '  const selectorFor = function(el) {',
      '    if (!el || el === document) return "document";',
      '    var tag = (el.tagName || "div").toLowerCase();',
      '    if (el && el.getAttribute && el.getAttribute("data-testid")) {',
      "      return sanitizeStableSelector(\`[data-testid=\\\"${String(el.getAttribute(\"data-testid\"))}\\\"]\`, tag);",
      '    }',
      '    var semanticParts = [];',
      '    if (el && el.getAttribute && el.getAttribute("role")) {',
      "      semanticParts.push(\`[role=\\\"${String(el.getAttribute(\"role\"))}\\\"]\`);",
      '    }',
      '    if (el && el.getAttribute && el.getAttribute("aria-label")) {',
      "      semanticParts.push(\`[aria-label=\\\"${String(el.getAttribute(\"aria-label\"))}\\\"]\`);",
      '    }',
      '    if (el && el.name) {',
      "      semanticParts.push(\`[name=\\\"${String(el.name)}\\\"]\`);",
      '    }',
      '    if (el && el.getAttribute && el.getAttribute("placeholder")) {',
      "      semanticParts.push(\`[placeholder=\\\"${String(el.getAttribute(\"placeholder\"))}\\\"]\`);",
      '    }',
      '    if (semanticParts.length > 1) {',
      '      return sanitizeStableSelector(tag + semanticParts.join(""), tag);',
      '    }',
      '    if (semanticParts.length === 1) {',
      '      return sanitizeStableSelector(tag + semanticParts[0], tag);',
      '    }',
      '    if (el && el.id && !isDynamicDomId(el.id)) return sanitizeStableSelector("#" + String(el.id), tag);',
      '    if (el && el.tagName) return sanitizeStableSelector(buildStableFallbackSelector(el), tag);',
      '    return "unknown";',
      '  };',
      '  const summarizeNode = function(el) {',
      '    if (!el || el.nodeType !== 1) return null;',
      '    const tag = (el.tagName || "").toLowerCase();',
      '    const text = makeText(el.innerText || el.textContent || el.value);',
      '    const attributes = {};',
      '    ["id", "name", "type", "role", "data-testid", "aria-label", "placeholder"].forEach(function(attr) {',
      '      if (el.getAttribute && el.getAttribute(attr)) { attributes[attr] = String(el.getAttribute(attr)); }',
      '    });',
      '    const interactive = ["button", "a", "input", "select", "textarea", "label", "summary"].includes(tag) || !!(el && el.onclick);',
      '    return {',
      '      tag,',
      '      id: el.id || null,',
      '      name: el.name || null,',
      '      type: el.type || null,',
      '      role: el.getAttribute && el.getAttribute("role") ? String(el.getAttribute("role")) : null,',
      '      text: text ? text.slice(0, 80) : "",',
      '      interactive,',
      '      attributes',
      '    };',
      '  };',
      '  const collectStructuredDom = function(root, limit) {',
      '    const maxNodes = limit || 10;',
      '    if (!root || !root.children || !root.children.length) return [];',
      '    const stack = Array.prototype.slice.call(root.children);',
      '    const results = [];',
      '    while (stack.length && results.length < maxNodes) {',
      '      const el = stack.shift();',
      '      if (!el || el.nodeType !== 1 || ["script", "style", "noscript"].includes((el.tagName || "").toLowerCase())) continue;',
      '      const summary = summarizeNode(el);',
      '      if (summary) { results.push(summary); }',
      '      const children = Array.prototype.slice.call(el.children || []);',
      '      if (children.length) { stack.push(...children.slice(0, 6)); }',
      '    }',
      '    return results;',
      '  };',
      '  const inferSemanticName = function(node) {',
      '    if (!node) return "uiBlock";',
      '    const raw = [node.id, node.name, node.getAttribute && node.getAttribute("aria-label"), node.getAttribute && node.getAttribute("placeholder"), node.textContent || node.innerText || ""].filter(Boolean).join(" ").toLowerCase();',
      '    if (!raw) return "uiBlock";',
      '    if (/login|signin|auth|email|password/.test(raw)) return "loginForm";',
      '    if (/register|signup|create account|new account/.test(raw)) return "signupForm";',
      '    if (/search|filter|query|lookup/.test(raw)) return "searchPanel";',
      '    if (/table|list|grid|rows|records/.test(raw)) return "dataTable";',
      '    if (/modal|dialog|popup/.test(raw)) return "dialog";',
      '    if (/nav|menu|header/.test(raw)) return "navigation";',
      '    if (/form|submit|save|continue/.test(raw)) return "formComponent";',
      '    return "uiBlock";',
      '  };',
            '  const buildSelectorFromNode = function(node) {',
      '    if (!node) return "unknown";',
      '    var tag = (node.tagName || "div").toLowerCase();',
      '    if (node.getAttribute && node.getAttribute("data-testid")) {',
      "      return sanitizeStableSelector('[data-testid=\"' + String(node.getAttribute(\"data-testid\")) + '\"]', tag);",
      '    }',
      '    var semanticParts = [];',
      '    if (node.getAttribute && node.getAttribute("role")) {',
      "      semanticParts.push('[role=\"' + String(node.getAttribute(\"role\")) + '\"]');",
      '    }',
      '    if (node.getAttribute && node.getAttribute("aria-label")) {',
      "      semanticParts.push('[aria-label=\"' + String(node.getAttribute(\"aria-label\")) + '\"]');",
      '    }',
      '    if (node.name) {',
      "      semanticParts.push('[name=\"' + String(node.name) + '\"]');",
      '    }',
      '    if (node.getAttribute && node.getAttribute("placeholder")) {',
      "      semanticParts.push('[placeholder=\"' + String(node.getAttribute(\"placeholder\")) + '\"]');",
      '    }',
      '    if (semanticParts.length > 1) {',
      '      return sanitizeStableSelector(tag + semanticParts.join(""), tag);',
      '    }',
      '    if (semanticParts.length === 1) {',
      '      return sanitizeStableSelector(tag + semanticParts[0], tag);',
      '    }',
      '    if (node.id && !isDynamicDomId(node.id)) return sanitizeStableSelector("#" + String(node.id), tag);',
      '    if (node.tagName) return sanitizeStableSelector(buildStableFallbackSelector(node), tag);',
      '    return "unknown";',
      '  };',
'  const collectUiControls = function(root, parentComponentId) {',
      '    const results = [];',
      '    const stack = root ? [root] : [];',
      '    while (stack.length) {',
      '      const node = stack.pop();',
      '      if (!node || node.nodeType !== 1) continue;',
      '      const tag = (node.tagName || "div").toLowerCase();',
      '      if (["input", "button", "select", "textarea", "a", "label", "summary"].includes(tag) || !!(node.getAttribute && node.getAttribute("role"))) {',
      '        const controlType = tag === "input" ? (node.type || "text") : tag === "button" ? "button" : tag === "select" ? "select" : tag === "textarea" ? "textarea" : tag === "a" ? "link" : "field";',
      '        results.push({',
      '          controlId: "control-" + (node.id || node.name || tag || results.length),',
      '          tag,',
      '          controlType,',
      '          label: node.getAttribute && (node.getAttribute("aria-label") || node.getAttribute("placeholder") || node.getAttribute("title")) || node.name || node.value || node.textContent || "",',
      '          name: node.name || null,',
      '          placeholder: node.getAttribute ? node.getAttribute("placeholder") : null,',
      '          value: node.value || null,',
      '          selector: buildSelectorFromNode(node),',
      '          role: node.getAttribute ? node.getAttribute("role") : null,',
      '          parentComponentId: parentComponentId || null,',
      '          interactive: true',
      '        });',
      '      }',
      '      const children = Array.prototype.slice.call(node.children || []);',
      '      if (children.length) { stack.push.apply(stack, children); }',
      '    }',
      '    return results;',
      '  };',
      '  const buildUiTreeFromNode = function(node, depth, path) {',
      '    if (!node || node.nodeType !== 1) return null;',
      '    const tag = (node.tagName || "div").toLowerCase();',
      '    const children = Array.prototype.slice.call(node.children || []).map(function(child) {',
      '      return buildUiTreeFromNode(child, depth + 1, (path || "/body") + "/" + String(tag));',
      '    }).filter(Boolean);',
      '    return {',
      '      id: node.id || (tag + "-" + depth),',
      '      tag,',
      '      path: path || "/body",',
      '      depth: depth || 0,',
      '      name: node.name || null,',
      '      type: node.type || null,',
      '      role: node.getAttribute ? node.getAttribute("role") : null,',
      '      label: (node.getAttribute && (node.getAttribute("aria-label") || node.getAttribute("title") || node.getAttribute("placeholder"))) || node.textContent || node.innerText || node.id || null,',
      '      selector: buildSelectorFromNode(node),',
      '      text: node.textContent ? String(node.textContent).replace(/\\s+/g, " ").trim().slice(0, 80) : "",',
      '      interactive: ["input", "button", "select", "textarea", "a", "label", "summary"].includes(tag) || !!(node.getAttribute && node.getAttribute("role")),',
      '      semanticName: inferSemanticName(node),',
      '      children: children',
      '    };',
      '  };',
      '  const buildUiStructureModel = function(root) {',
      '    const page = {',
      '      pageId: "page-1",',
      '      url: location.href,',
      '      title: document.title,',
      '      viewport: { width: window.innerWidth || 1440, height: window.innerHeight || 900 },',
      '      timestamp: new Date().toISOString(),',
      '      status: "ready"',
      '    };',
      '    const regions = [];',
      '    const components = [];',
      '    const controls = [];',
      '    const stack = root ? [root] : [];',
      '    while (stack.length) {',
      '      const node = stack.pop();',
      '      if (!node || node.nodeType !== 1) continue;',
      '      const tag = (node.tagName || "div").toLowerCase();',
      '      const isRegion = ["header", "nav", "main", "aside", "section", "footer", "article", "dialog", "table", "ul", "ol", "form"].includes(tag);',
      '      if (isRegion) {',
      '        regions.push({',
      '          regionId: "region-" + (node.id || node.name || tag || regions.length),',
      '          type: tag,',
      '          label: (node.getAttribute && (node.getAttribute("aria-label") || node.getAttribute("title"))) || node.id || node.name || inferSemanticName(node),',
      '          role: node.getAttribute ? node.getAttribute("role") : null,',
      '          selector: buildSelectorFromNode(node),',
      '          visible: !!(node.offsetParent !== null || node === document.body)',
      '        });',
      '      }',
      '      if (tag === "form" || /form|table|list|grid|panel|card|dialog/.test(inferSemanticName(node))) {',
      '        components.push({',
      '          componentId: "component-" + (node.id || node.name || tag || components.length),',
      '          type: tag,',
      '          semanticName: inferSemanticName(node),',
      '          selector: buildSelectorFromNode(node),',
      '          parentRegionId: null,',
      '          children: []',
      '        });',
      '      }',
      '      const children = Array.prototype.slice.call(node.children || []);',
      '      if (children.length) { stack.push.apply(stack, children); }',
      '    }',
      '    const rootChildren = Array.prototype.slice.call((root && root.children) || []);',
      '    rootChildren.forEach(function(child) {',
      '      controls.push.apply(controls, collectUiControls(child));',
      '    });',
      '    const tree = root ? buildUiTreeFromNode(root, 0, "/body") : { tag: "body", path: "/body", depth: 0, children: [] };',
      '    const semanticSummary = {',
      '      primaryRegions: regions.slice(0, 4).map(function(region) { return region.label || region.type; }),',
      '      primaryComponents: components.slice(0, 4).map(function(component) { return component.semanticName || component.type; }),',
      '      interactiveControls: controls.slice(0, 6).map(function(control) { return (control.tag || "control") + ":" + (control.label || control.controlType || "field"); })',
      '    };',
      '    return { page, regions, components, controls, tree, semanticSummary, counts: { regions: regions.length, components: components.length, controls: controls.length } };',
      '  };',
      '  const captureSnapshot = function(label) {',
      '    var root = document.body || document.documentElement;',
      '    var text = root && root.innerText ? root.innerText.replace(/\\s+/g, " ").trim() : "";',
      '    var domElements = collectStructuredDom(root, 12);',
      '    var uiStructure = buildUiStructureModel(root);',
      '    return {',
      '      id: makeId("snapshot"),',
      '      label: label || "snapshot",',
      '      timestamp: new Date().toISOString(),',
      '      url: location.href,',
      '      title: document.title,',
      '      summary: text ? text.slice(0, 220) : "No visible text",',
      '      text: text,',
      '      domSummary: domElements,',
      '      structuredDomSummary: {',
      '        root: root && root.tagName ? root.tagName.toLowerCase() : "body",',
      '        counts: {',
      '          elements: domElements.length,',
      '          interactive: domElements.filter(function(node) { return !!node.interactive; }).length,',
      '          regions: uiStructure.counts.regions,',
      '          components: uiStructure.counts.components,',
      '          controls: uiStructure.counts.controls',
      '        },',
      '        elements: domElements,',
      '        textPreview: text ? text.slice(0, 220) : "No visible text",',
      '        uiStructure: uiStructure',
      '      }',
      '    };',
      '  };',
      '  const lastPublishedPayload = { value: "" };',
      '  const publish = function() {',
      '    var payload = { actions: state.actions, requests: state.requests, snapshots: state.snapshots };',
      '    var signature = JSON.stringify({',
      '      actions: state.actions.length,',
      '      requests: state.requests.length,',
      '      snapshots: state.snapshots.length,',
      '      lastAction: state.actions[state.actions.length - 1] || null,',
      '      lastSnapshot: state.snapshots[state.snapshots.length - 1] || null',
      '    });',
      '    if (signature === lastPublishedPayload.value) return;',
      '    lastPublishedPayload.value = signature;',
      '    window.__alienRecordData__ = payload;',
      '  };',
      '  const inputTimers = new WeakMap();',
      '  const lastInputValueBySelector = new Map();',
      '  const capturedInputBySelector = new Map();',
      '  const flushInputRecord = function(target, reason) {',
      '    if (!target || !("value" in target)) return;',
      '    var selector = selectorFor(target);',
      '    var finalValue = makeText(target.value);',
      '    if (!finalValue) return;',
      '    var lastValue = lastInputValueBySelector.get(selector);',
      '    var signature = selector + "::" + finalValue;',
      '    if (capturedInputBySelector.get(selector) === signature) return;',
      '    if (lastValue === finalValue && reason !== "input") return;',
      '    lastInputValueBySelector.set(selector, finalValue);',
      '    capturedInputBySelector.set(selector, signature);',
      '    pushAction("input", target, { value: finalValue, trigger: reason || "input" });',
      '    pushSnapshot("input");',
      '    if (inputTimers.has(target)) {',
      '      clearTimeout(inputTimers.get(target));',
      '      inputTimers.delete(target);',
      '    }',
      '  };',
      '  const scheduleInputRecord = function(target, trigger) {',
      '    if (!target || !("value" in target)) return;',
      '    var selector = selectorFor(target);',
      '    var nextValue = makeText(target.value);',
      '    if (!nextValue) return;',
      '    if (trigger === "input") {',
      '      if (inputTimers.has(target)) clearTimeout(inputTimers.get(target));',
      '      var timer = setTimeout(function() {',
      '        if (document.activeElement !== target) {',
      '          flushInputRecord(target, "debounce");',
      '        }',
      '        inputTimers.delete(target);',
      '      }, inputDebounceMs);',
      '      inputTimers.set(target, timer);',
      '      lastInputValueBySelector.set(selector, nextValue);',
      '      flushInputRecord(target, "input");',
      '      return;',
      '    }',
      '    if (trigger === "focus") {',
      '      lastInputValueBySelector.set(selector, nextValue);',
      '      return;',
      '    }',
      '    lastInputValueBySelector.set(selector, nextValue);',
      '    flushInputRecord(target, trigger || "input");',
      '  };',
      '  const lastUiEventSignature = { value: "" };',
      '  const pushSnapshot = function(label) {',
      '    var snapshot = captureSnapshot(label);',
      '    var last = state.snapshots[state.snapshots.length - 1] || null;',
      '    var sameSummary = last && last.label === snapshot.label && last.url === snapshot.url && String(last.summary || "") === String(snapshot.summary || "") && String(last.text || "") === String(snapshot.text || "");',
      '    if (sameSummary) return;',
      '    state.snapshots.push(snapshot);',
      '    publish();',
      '  };',
      '  const pushAction = function(type, target, extra) {',
      '    var node = target || null;',
      '    var selector = node && node.tagName ? selectorFor(node) : "unknown";',
      '    var valueSignature = makeText(node && node.value) + "|" + makeText(extra && extra.value) + "|" + String(type) + "|" + String(selector);',
      '    var now = Date.now();',
      '    if (lastUiEventSignature.value === valueSignature && now - (lastUiEventSignature.at || 0) < 150) return null;',
      '    lastUiEventSignature.value = valueSignature;',
      '    lastUiEventSignature.at = now;',
      '    var beforeSnapshot = captureSnapshot("before");',
      '    var action = Object.assign({',
      '      id: makeId("action"),',
      '      type: type,',
      '      timestamp: new Date().toISOString(),',
      '      url: location.href,',
      '      beforeSnapshot: beforeSnapshot,',
      '      afterSnapshot: null,',
      '      target: {',
      '        selector: selector,',
      '        text: makeText(node && (node.innerText || node.textContent || node.value)),',
      '        value: makeText(node && node.value)',
      '      }',
      '    }, extra || {});',
      '    action.afterSnapshot = captureSnapshot("after");',
      '    state.actions.push(action);',
      '    publish();',
      '    return action;',
      '  };',
      '  document.addEventListener("click", function(event) { var target = event.target; pushAction("click", target); pushSnapshot("click"); }, true);',
      '  document.addEventListener("focusin", function(event) { var target = event.target; if (!target || !("value" in target)) return; scheduleInputRecord(target, "focus"); }, true);',
      '  document.addEventListener("input", function(event) { var target = event.target; if (!target || !("value" in target)) return; scheduleInputRecord(target, "input"); }, true);',
      '  document.addEventListener("change", function(event) { var target = event.target; if (!target || !("value" in target)) return; scheduleInputRecord(target, "change"); }, true);',
      '  document.addEventListener("blur", function(event) { var target = event.target; if (!target || !("value" in target)) return; flushInputRecord(target, "blur"); }, true);',
      '  var originalFetch = window.fetch.bind(window);',
      '  window.fetch = function() {',
      '    var input = arguments[0]; var init = arguments[1] || {}; var requestUrl = typeof input === "string" ? input : (input && input.url) ? input.url : ""; var method = String(init.method || (input && input.method) || "GET").toUpperCase();',
      '    var request = { id: makeId("request"), method: method, url: requestUrl, startedAt: new Date().toISOString(), statusCode: "pending", duration: 0, classification: "unknown", responseBody: "" };',
      '    state.requests.push(request);',
      '    publish();',
      '    return originalFetch.apply(window, arguments).then(function(response) {',
      '      var index = state.requests.findIndex(function(item) { return item.id === request.id; });',
      '      if (index !== -1) {',
      '        var cloned = Object.assign({}, state.requests[index], { statusCode: response.status, duration: Date.now() - Date.parse(request.startedAt), classification: "unknown" });',
      '        state.requests[index] = cloned;',
      '        publish();',
      '      }',
      '      return response;',
      '    }).catch(function(error) {',
      '      var index = state.requests.findIndex(function(item) { return item.id === request.id; });',
      '      if (index !== -1) {',
      '        var cloned = Object.assign({}, state.requests[index], { statusCode: "error", duration: Date.now() - Date.parse(request.startedAt), classification: "unknown" });',
      '        state.requests[index] = cloned;',
      '        publish();',
      '      }',
      '      throw error;',
      '    });',
      '  };',
      '  var originalOpen = XMLHttpRequest.prototype.open;',
      '  var originalSend = XMLHttpRequest.prototype.send;',
      '  XMLHttpRequest.prototype.open = function(method, url) {',
      '    this.__recordMethod = String(method || "GET").toUpperCase();',
      '    this.__recordUrl = String(url || "");',
      '    this.__recordStartedAt = Date.now();',
      '    return originalOpen.apply(this, arguments);',
      '  };',
      '  XMLHttpRequest.prototype.send = function(body) {',
      '    var request = { id: makeId("request"), method: this.__recordMethod || "GET", url: this.__recordUrl || "", startedAt: new Date(this.__recordStartedAt || Date.now()).toISOString(), statusCode: "pending", duration: 0, classification: "unknown", responseBody: "" };',
      '    state.requests.push(request);',
      '    publish();',
      '    var onReadyStateChange = this.onreadystatechange;',
      '    var onLoad = this.onload;',
      '    var finish = function() {',
      '      var index = state.requests.findIndex(function(item) { return item.id === request.id; });',
      '      if (index !== -1) {',
      '        var next = Object.assign({}, state.requests[index], { statusCode: this.status || "unknown", duration: Date.now() - (this.__recordStartedAt || Date.now()), classification: "unknown" });',
      '        state.requests[index] = next;',
      '        publish();',
      '      }',
      '    }.bind(this);',
      '    this.onreadystatechange = function() {',
      '      if (this.readyState === 4) finish();',
      '      if (typeof onReadyStateChange === "function") return onReadyStateChange.apply(this, arguments);',
      '    }.bind(this);',
      '    this.onload = function() {',
      '      finish();',
      '      if (typeof onLoad === "function") return onLoad.apply(this, arguments);',
      '    }.bind(this);',
      '    return originalSend.call(this, body);',
      '  };',
      '  try { pushSnapshot("initial"); } catch (error) { console.warn("record-test initial snapshot failed", error); }',
      '  window.__alienRecordInstalled__ = true;',
      '  window.__alienRecordData__ = { actions: state.actions, requests: state.requests, snapshots: state.snapshots };',
      '})();',
    ].join('\n');

    try {
      await recordWindow.webContents.executeJavaScript(instrumentScript);
      recordWindow.show();
    } catch (error) {
      console.error('[record-test] instrument failed', error);
    }
  };

  recordWindow.webContents.on('did-finish-load', injectRecordScript);
  recordWindow.webContents.on('did-navigate', injectRecordScript);
  recordWindow.webContents.on('did-navigate-in-page', injectRecordScript);

  recordWindow.webContents.on('render-process-gone', () => {
    session.status = 'stopped';
    updateRecordSession(sessionId, {
      actions: session.actions,
      requests: session.requests,
      snapshots: session.snapshots,
    });
  });

  recordWindow.on('closed', () => {
    session.status = 'stopped';
    if (session.poller) clearInterval(session.poller);
    updateRecordSession(sessionId, {
      actions: session.actions,
      requests: session.requests,
      snapshots: session.snapshots,
    });
  });

  session.poller = setInterval(async () => {
    try {
      const data = await recordWindow.webContents.executeJavaScript(
        '(() => window.__alienRecordData__ || { actions: [], requests: [], snapshots: [] })();'
      );
      if (data && shouldAcceptRecordPayload(session, data)) {
        updateRecordSession(sessionId, data);
      }
    } catch (error) {
      // Ignore transient polling errors until page is ready.
    }
  }, 1200);

  recordWindow.loadURL(session.url);
}

ipcMain.handle('record-test:start', async (event, payload = {}) => {
  const url = payload.url || 'https://example.com';
  const note = payload.note || 'Record Test session';
  const inputDebounceMs = Number(payload.inputDebounceMs ?? payload.debounceMs ?? 250);
  const recordMode = normalizeRecordMode(payload.recordMode ?? payload.exportMode ?? payload.mode ?? 'balanced');
  const sessionId = `record-${Date.now()}`;
  const session = makeRecordSession(sessionId, url, note, inputDebounceMs, recordMode);
  recordSessions.set(sessionId, session);
  attachRecordMonitor(session);

  return {
    sessionId,
    status: 'running',
    url,
    note,
    recordMode,
  };
});

ipcMain.handle('record-test:stop', async (event, payload = {}) => {
  const sessionId = payload.sessionId;
  const session = recordSessions.get(sessionId);
  if (!session) {
    return { sessionId, status: 'stopped', actions: [], requests: [], snapshots: [] };
  }

  session.status = 'stopped';
  if (session.window && !session.window.isDestroyed()) {
    session.window.close();
  }
  if (session.poller) clearInterval(session.poller);

  const traces = buildActionTrace(session.actions, session.requests);
  const apiChains = buildApiChains(session.actions, session.requests);
  const generatedScript = buildGeneratedScript(session.actions, session.requests);
  const script = buildScriptSnippet(session.actions, session.requests);
  const playwrightSpec = buildPlaywrightSpec(session.actions, session.requests);

  return {
    sessionId,
    status: 'stopped',
    actions: session.actions,
    requests: session.requests,
    snapshots: session.snapshots,
    traces,
    apiChains,
    generatedScript,
    script,
    playwrightSpec,
  };
});

ipcMain.handle('record-test:getSession', async (event, payload = {}) => {
  const sessionId = payload.sessionId;
  const session = recordSessions.get(sessionId);
  if (!session) {
    return { sessionId, status: 'idle', actions: [], requests: [], snapshots: [] };
  }

  return {
    sessionId,
    status: session.status,
    url: session.url,
    note: session.note,
    createdAt: session.createdAt,
    actions: session.actions,
    requests: session.requests,
    snapshots: session.snapshots,
    traces: session.traces || buildActionTrace(session.actions, session.requests),
    apiChains: session.apiChains || buildApiChains(session.actions, session.requests),
    generatedScript: session.generatedScript || buildGeneratedScript(session.actions, session.requests),
    script: session.script || buildScriptSnippet(session.actions, session.requests),
    playwrightSpec: session.playwrightSpec || buildPlaywrightSpec(session.actions, session.requests),
  };
});

ipcMain.handle('record-test:export', async (event, payload = {}) => {
  const sessionId = payload.sessionId;
  const session = recordSessions.get(sessionId);
  const outputDir = getRecordStorageDir();
  const recordMode = normalizeRecordMode(payload.mode || payload.recordMode || (session && session.recordMode) || 'balanced');

  const traces = session ? session.traces || buildActionTrace(session.actions, session.requests) : [];
  const apiChains = session ? session.apiChains || buildApiChains(session.actions, session.requests) : [];
  const generatedScript = session ? session.generatedScript || buildGeneratedScript(session.actions, session.requests) : [];
  const script = session ? session.script || buildScriptSnippet(session.actions, session.requests) : '';
  const playwrightSpec = session ? session.playwrightSpec || buildPlaywrightSpec(session.actions, session.requests) : '';

  const data = session ? {
    sessionId,
    url: session.url,
    note: session.note,
    createdAt: session.createdAt,
    status: session.status,
    actions: session.actions,
    requests: session.requests,
    snapshots: session.snapshots,
    traces,
    apiChains,
    generatedScript,
    script,
    playwrightSpec,
    recordMode,
  } : {
    sessionId,
    actions: [],
    requests: [],
    snapshots: [],
    traces: [],
    apiChains: [],
    generatedScript: [],
    script: '',
    playwrightSpec: '',
    recordMode,
  };

  const bundle = buildExportBundle(data, recordMode);
  const jsonPath = path.join(outputDir, bundle.jsonFileName);
  const specPath = path.join(outputDir, bundle.specFileName);
  const htmlPath = path.join(outputDir, bundle.htmlFileName);
  fs.writeFileSync(jsonPath, bundle.jsonContent, 'utf8');
  fs.writeFileSync(specPath, bundle.specContent, 'utf8');
  fs.writeFileSync(htmlPath, bundle.htmlContent, 'utf8');

  return {
    path: jsonPath,
    jsonPath,
    specPath,
    htmlPath,
    ok: true,
    recordMode,
    files: {
      json: jsonPath,
      spec: specPath,
      html: htmlPath,
    },
  };
});

function createWindow() {
  console.log('[main] Creating window...');
  console.log('[main] __dirname:', __dirname);
  console.log('[main] preload path:', path.join(__dirname, '..', 'preload.js'));

  overrideUserData();

  mainWindow = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: '#0A0E14',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,  // 禁用 sandbox 以确保 preload 能访问 Node.js 模块
    },
    icon: path.join(__dirname, '..', '..', 'assets', 'icon.ico'),
    title: 'AlienTestTools',
    show: false,
  });

  setupFiddler(mainWindow);

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// IPC handlers
ipcMain.handle('send-request', async (event, config) => {
  console.log('[main] send-request handler called');
  console.log('[main] config:', JSON.stringify(config, null, 2));

  return new Promise((resolve) => {
    const startTime = Date.now();
    const url = new URL(config.url);
    const isHttps = url.protocol === 'https:';
    const httpModule = isHttps ? https : http;

    const options = {
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: url.pathname + url.search,
      method: config.method || 'GET',
      headers: config.headers || {},
    };

    console.log('[main] Request options:', JSON.stringify(options, null, 2));

    const req = httpModule.request(options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        const duration = Date.now() - startTime;
        console.log('[main] Request completed in', duration, 'ms');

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
      console.error('[main] Request error:', error);
      resolve({
        success: false,
        error: error.message,
      });
    });

    // Send body if present
    if (config.body && ['POST', 'PUT', 'PATCH'].includes(config.method)) {
      req.write(config.body);
    }

    req.end();
  });
});

