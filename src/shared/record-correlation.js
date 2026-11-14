function safeTime(value) {
  if (value === undefined || value === null || value === '') {
    return Number.NaN;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function normalizeUrl(value) {
  if (!value) return '';
  const text = String(value).trim().toLowerCase();
  if (!text) return '';

  try {
    const parsed = new URL(text);
    return `${parsed.hostname}${parsed.pathname}`;
  } catch (error) {
    return text;
  }
}

function getDomainMatchScore(actionUrl, requestUrl) {
  if (!actionUrl && !requestUrl) return 0;

  const actionHost = normalizeUrl(actionUrl);
  const requestHost = normalizeUrl(requestUrl);
  if (!actionHost || !requestHost) return 0;

  if (actionHost === requestHost) return 3;
  if (requestHost.includes(actionHost) || actionHost.includes(requestHost)) return 2;

  const actionParts = actionHost.split('/')[0].split('.');
  const requestParts = requestHost.split('/')[0].split('.');
  if (actionParts.length >= 2 && requestParts.length >= 2) {
    const actionRoot = actionParts.slice(-2).join('.');
    const requestRoot = requestParts.slice(-2).join('.');
    if (actionRoot === requestRoot) return 2;
  }

  return 0;
}

function extractSemanticTokens(value) {
  if (value === undefined || value === null || value === '') return [];

  const raw = String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-./?=&%]+/g, ' ')
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5\s]/g, ' ')
    .toLowerCase();

  const stopWords = new Set(['the', 'and', 'or', 'with', 'for', 'from', 'into', 'to', 'on', 'of', 'in', 'a', 'an', 'is', 'be', 'by', 'as', 'at', 'via', 'this', 'that']);
  return raw.split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 1 && !stopWords.has(token));
}

function buildSemanticTokens(action, request) {
  const actionText = [
    action && action.type,
    action && action.target && action.target.text,
    action && action.target && action.target.selector,
    action && action.target && action.target.value,
    action && action.url,
  ].filter(Boolean).join(' ');

  const requestTokens = [];
  if (request && request.url) {
    try {
      const parsed = new URL(request.url, 'https://example.com');
      requestTokens.push(...extractSemanticTokens(parsed.pathname));
      requestTokens.push(...extractSemanticTokens(parsed.search));
    } catch (error) {
      requestTokens.push(...extractSemanticTokens(request.url));
    }
  }

  const actionTokens = extractSemanticTokens(actionText);
  const fullTokens = [...new Set([...actionTokens, ...requestTokens])];
  return { actionTokens, requestTokens, fullTokens };
}

function scoreSemanticMatch(action, request) {
  if (!action || !request) return 0;
  const { actionTokens, requestTokens } = buildSemanticTokens(action, request);
  if (!actionTokens.length || !requestTokens.length) return 0;

  const overlap = new Set(
    actionTokens.filter((token) => requestTokens.includes(token))
  );

  if (!overlap.size) {
    return 0;
  }

  const union = new Set([...actionTokens, ...requestTokens]);
  return Math.min(1, overlap.size / Math.max(1, union.size / 2));
}

function classifySingleRequest(action, request) {
  if (!action || !request) {
    return { classification: 'background', actionId: null, score: 0, confidence: 0 };
  }

  const actionTime = safeTime(action.timestamp);
  const requestTime = safeTime(request.startedAt || request.timestamp || request.createdAt);

  if (!Number.isFinite(actionTime) || !Number.isFinite(requestTime)) {
    return { classification: 'background', actionId: null, score: 0, confidence: 0 };
  }

  const deltaMs = requestTime - actionTime;
  if (deltaMs < 0) {
    return { classification: 'background', actionId: null, score: 0, confidence: 0 };
  }

  const actionUrl = action.url || '';
  const requestUrl = request.url || '';
  const domainMatch = getDomainMatchScore(actionUrl, requestUrl);
  const requestMethod = String(request.method || 'GET').toUpperCase();
  const actionHost = (() => {
    try { return new URL(actionUrl).hostname; } catch (error) { return normalizeUrl(actionUrl).split('/')[0] || ''; }
  })();
  const requestHost = (() => {
    try { return new URL(requestUrl).hostname; } catch (error) { return normalizeUrl(requestUrl).split('/')[0] || ''; }
  })();
  const sameExactHost = Boolean(actionHost && requestHost && actionHost === requestHost);
  const sameRootHost = Boolean(actionHost && requestHost && actionHost.split('.').slice(-2).join('.') === requestHost.split('.').slice(-2).join('.'));
  const urlSignal = /api|graphql|search|login|query|fetch|xhr|ajax|submit|auth|session|route|v1|v2|search/.test(requestUrl);
  const actionPath = normalizeUrl(actionUrl).split('/').slice(1).join('/') || '';
  const requestPath = normalizeUrl(requestUrl).split('/').slice(1).join('/') || '';
  const pathMatch = !!(actionPath && requestPath && (actionPath === requestPath || requestPath.includes(actionPath) || actionPath.includes(requestPath)));
  const mutatingMethod = requestMethod === 'POST' || requestMethod === 'PUT' || requestMethod === 'PATCH' || requestMethod === 'DELETE';
  const semanticMatch = scoreSemanticMatch(action, request);

  let score = 0;
  if (sameExactHost) score += 30;
  else if (sameRootHost) score += 8;
  if (pathMatch) score += 16;
  if (urlSignal) score += 18;
  if (mutatingMethod) score += 14;
  if (semanticMatch > 0) score += semanticMatch * 40;
  if (deltaMs <= 500) score += 26;
  else if (deltaMs <= 1500) score += 20;
  else if (deltaMs <= 4000) score += 14;
  else if (deltaMs <= 8000) score += 8;

  const directCandidate = sameExactHost && (deltaMs <= 5000) && (urlSignal || mutatingMethod || pathMatch || semanticMatch > 0.2);
  const indirectCandidate = (sameExactHost && deltaMs <= 15000 && (urlSignal || pathMatch || semanticMatch > 0.15)) || (!sameExactHost && sameRootHost && deltaMs <= 5000 && (urlSignal || mutatingMethod || semanticMatch > 0.25));

  if (directCandidate || score >= 72) {
    return { classification: 'direct', actionId: action.id || null, score: Math.min(100, score + 20), confidence: Math.min(1, (score + 20) / 100) };
  }

  if ((indirectCandidate || (score >= 42 && (urlSignal || pathMatch || semanticMatch > 0.15))) && !(score >= 42 && !urlSignal && !pathMatch && semanticMatch === 0)) {
    return { classification: 'indirect', actionId: action.id || null, score: Math.min(90, score + 8), confidence: Math.min(1, (score + 8) / 100) };
  }

  return { classification: 'background', actionId: null, score: 0, confidence: 0 };
}

function correlateRequests(actions, requests) {
  const safeActions = Array.isArray(actions) ? actions.filter(Boolean) : [];
  const safeRequests = Array.isArray(requests) ? requests.filter(Boolean) : [];

  return safeRequests.map((request) => {
    let best = { classification: 'background', actionId: null, score: -1, confidence: 0 };

    for (const action of safeActions) {
      const candidate = classifySingleRequest(action, request);
      if (candidate.score > best.score) {
        best = candidate;
      }
    }

    return {
      ...request,
      classification: best.classification,
      actionId: best.actionId || request.actionId || null,
      matchedActionId: best.actionId || request.actionId || null,
      confidence: best.confidence || 0,
      score: best.score || 0,
    };
  });
}

function extractRequestParams(rawUrl) {
  if (!rawUrl) return { params: {}, path: '', segments: [] };

  try {
    const parsed = new URL(rawUrl, 'https://example.com');
    const params = {};
    parsed.searchParams.forEach((value, key) => {
      params[key] = value;
    });

    return {
      params,
      path: parsed.pathname,
      segments: parsed.pathname.split('/').filter(Boolean),
      host: parsed.hostname,
    };
  } catch (error) {
    return {
      params: {},
      path: String(rawUrl),
      segments: String(rawUrl).split('/').filter(Boolean),
      host: '',
    };
  }
}

function buildRequestDetail(action, request) {
  const actionValue = [
    action && action.target && action.target.text,
    action && action.target && action.target.value,
    action && action.target && action.target.selector,
    action && action.type,
  ].filter(Boolean).join(' ');

  const requestMeta = extractRequestParams(request && request.url);
  const actionTokens = extractSemanticTokens(actionValue);
  const requestTokens = extractSemanticTokens(`${requestMeta.path} ${JSON.stringify(requestMeta.params)}`);
  const paramMatches = Object.entries(requestMeta.params || {})
    .map(([key, value]) => {
      const keyMatch = actionTokens.includes(key.toLowerCase()) || actionTokens.some((token) => String(key).toLowerCase().includes(token));
      const valueMatch = typeof value === 'string' && actionTokens.some((token) => String(value).toLowerCase().includes(token));
      return {
        key,
        value,
        matched: keyMatch || valueMatch,
      };
    })
    .filter((entry) => entry.matched);

  const matchedKeys = paramMatches.map((entry) => entry.key);
  const summary = [
    request && request.method ? request.method.toUpperCase() : 'GET',
    request && request.url ? request.url : '',
    matchedKeys.length ? `matched params: ${matchedKeys.join(', ')}` : 'parameter overlap: none',
    actionValue ? `action context: ${actionValue}` : 'action context: unknown',
  ].filter(Boolean).join(' • ');

  return {
    parameters: requestMeta.params,
    paramKeys: Object.keys(requestMeta.params || {}),
    parameterMatches: paramMatches,
    matchedKeys,
    summary,
    actionTokens,
    requestTokens,
    semanticScore: scoreSemanticMatch(action, request),
    path: requestMeta.path,
    host: requestMeta.host,
  };
}

function hasMeaningfulRecordContent(value) {
  if (!Array.isArray(value)) return false;
  return value.some((entry) => entry && typeof entry === 'object');
}

function shouldAcceptRecordPayload(session, payload) {
  if (!payload || typeof payload !== 'object') {
    return false;
  }

  const currentHasData = hasMeaningfulRecordContent(session && session.actions)
    || hasMeaningfulRecordContent(session && session.requests)
    || hasMeaningfulRecordContent(session && session.snapshots);

  const incomingHasData = hasMeaningfulRecordContent(payload.actions)
    || hasMeaningfulRecordContent(payload.requests)
    || hasMeaningfulRecordContent(payload.snapshots);

  if (!incomingHasData && currentHasData) {
    return false;
  }

  return true;
}

function dedupeRecordEntries(entries) {
  const safeEntries = Array.isArray(entries) ? entries.filter(Boolean) : [];
  const seen = new Set();

  return safeEntries.filter((entry) => {
    if (!entry || typeof entry !== 'object') return false;

    const identity = entry.id
      || [entry.type, entry.method, entry.url, entry.label, entry.summary, entry.timestamp, entry.startedAt].filter(Boolean).join('|');

    if (!identity || seen.has(identity)) {
      return false;
    }

    seen.add(identity);
    return true;
  });
}

function coalesceInputActions(actions) {
  const safeActions = Array.isArray(actions) ? actions.filter(Boolean) : [];
  const result = [];

  safeActions.forEach((action) => {
    if (!action || action.type !== 'input') {
      result.push(action);
      return;
    }

    const selector = getSelectorFromAction(action);
    const currentTargetValue = action.target && action.target.value != null ? String(action.target.value) : '';
    const currentTime = safeTime(action.timestamp);

    let mergeIndex = -1;
    for (let index = result.length - 1; index >= 0; index -= 1) {
      const previous = result[index];
      if (!previous || previous.type !== 'input') continue;

      const previousSelector = getSelectorFromAction(previous);
      const previousTargetValue = previous.target && previous.target.value != null ? String(previous.target.value) : '';
      const previousTime = safeTime(previous.timestamp);

      if (previousSelector !== selector) continue;

      const isProgressiveSameField = previousTargetValue && currentTargetValue && (
        currentTargetValue.startsWith(previousTargetValue)
        || previousTargetValue.startsWith(currentTargetValue)
        || currentTargetValue.includes(previousTargetValue)
        || previousTargetValue.includes(currentTargetValue)
      );

      const isBurstWithinWindow = Number.isFinite(previousTime) && Number.isFinite(currentTime) && currentTime - previousTime <= 2500;
      if (isProgressiveSameField || isBurstWithinWindow) {
        mergeIndex = index;
        break;
      }
    }

    if (mergeIndex !== -1) {
      const previous = result[mergeIndex];
      const mergedTarget = {
        ...(previous.target || {}),
        ...(action.target || {}),
        selector,
        value: currentTargetValue || previous.target?.value || previous.value || '',
      };

      result[mergeIndex] = {
        ...previous,
        ...action,
        id: action.id || previous.id,
        timestamp: action.timestamp || previous.timestamp,
        target: mergedTarget,
        value: action.value ?? previous.value ?? (currentTargetValue || previous.target?.value || ''),
        beforeSnapshot: previous.beforeSnapshot || action.beforeSnapshot || null,
        afterSnapshot: action.afterSnapshot || previous.afterSnapshot || null,
      };
      return;
    }

    result.push(action);
  });

  return result;
}

function mergeRecordPayload(session, payload) {
  const safeSession = session || {};
  const merged = {
    actions: dedupeRecordEntries([
      ...(Array.isArray(safeSession.actions) ? safeSession.actions : []),
      ...(Array.isArray(payload && payload.actions) ? payload.actions : []),
    ]),
    requests: dedupeRecordEntries([
      ...(Array.isArray(safeSession.requests) ? safeSession.requests : []),
      ...(Array.isArray(payload && payload.requests) ? payload.requests : []),
    ]),
    snapshots: dedupeRecordEntries([
      ...(Array.isArray(safeSession.snapshots) ? safeSession.snapshots : []),
      ...(Array.isArray(payload && payload.snapshots) ? payload.snapshots : []),
    ]),
  };

  return merged;
}

function buildActionChainReport(actions, requests) {
  const safeActions = Array.isArray(actions) ? actions.filter(Boolean) : [];
  const safeRequests = Array.isArray(requests) ? requests.filter(Boolean) : [];

  return safeActions.map((action) => {
    const actionId = action.id || null;
    const relatedRequests = safeRequests
      .filter((request) => (request.matchedActionId || request.actionId) === actionId)
      .map((request) => {
        const detail = buildRequestDetail(action, request);
        return {
          id: request.id || null,
          method: request.method || 'GET',
          url: request.url || '',
          classification: request.classification || 'background',
          confidence: Number(request.confidence) || 0,
          score: Number(request.score) || 0,
          matchedActionId: request.matchedActionId || request.actionId || null,
          detail,
        };
      });

    const directRequestCount = relatedRequests.filter((request) => request.classification === 'direct').length;
    const indirectRequestCount = relatedRequests.filter((request) => request.classification === 'indirect').length;
    const confidence = relatedRequests.length
      ? Math.min(1, relatedRequests.reduce((sum, request) => sum + (Number(request.confidence) || 0), 0) / relatedRequests.length)
      : 0;

    return {
      actionId,
      actionType: action.type || 'action',
      selector: action.target && action.target.selector ? action.target.selector : null,
      url: action.url || '',
      summary: `${action.type || 'action'}${action.target && action.target.selector ? ` @ ${action.target.selector}` : ''}`,
      requests: relatedRequests,
      directRequestCount,
      indirectRequestCount,
      confidence,
      detailSummary: `${directRequestCount} direct / ${indirectRequestCount} indirect / ${relatedRequests.length - directRequestCount - indirectRequestCount} background`,
    };
  }).filter((entry) => entry.requests.length > 0);
}

function buildActionTrace(actions, requests) {
  const safeActions = Array.isArray(actions) ? actions.filter(Boolean) : [];
  const safeRequests = Array.isArray(requests) ? requests.filter(Boolean) : [];

  return safeActions.map((action) => {
    const actionId = action.id || null;
    const relatedRequests = safeRequests.filter((request) => {
      const requestActionId = request.matchedActionId || request.actionId || null;
      if (actionId && requestActionId === actionId) return true;

      const actionTime = safeTime(action.timestamp);
      const requestTime = safeTime(request.startedAt || request.timestamp || request.createdAt);
      if (!Number.isFinite(actionTime) || !Number.isFinite(requestTime)) {
        return false;
      }

      return requestTime >= actionTime && requestTime <= actionTime + 15000 && (request.classification === 'direct' || request.classification === 'indirect');
    }).map((request) => ({
      ...request,
      matchReason: request.classification || 'background',
    }));

    return {
      id: actionId || `trace-${safeActions.indexOf(action)}`,
      actionId,
      type: action.type || 'action',
      timestamp: action.timestamp || new Date().toISOString(),
      url: action.url || '',
      selector: action.target && action.target.selector ? action.target.selector : null,
      beforeSnapshot: action.beforeSnapshot || null,
      afterSnapshot: action.afterSnapshot || null,
      relatedRequests,
      summary: `${action.type || 'action'}${action.target && action.target.selector ? ` @ ${action.target.selector}` : ''}`,
    };
  });
}

function inferSemanticName(node) {
  const raw = [
    node && node.id,
    node && node.name,
    node && node.label,
    node && node.role,
    node && node['aria-label'],
    node && node.placeholder,
    node && node.text,
  ].filter(Boolean).map((value) => String(value)).join(' ');

  const text = raw.toLowerCase();
  if (!text) return 'uiBlock';
  if (/login|signin|auth|email|password/.test(text)) return 'loginForm';
  if (/register|signup|create account|new account/.test(text)) return 'signupForm';
  if (/search|filter|query|lookup/.test(text)) return 'searchPanel';
  if (/table|list|grid|rows|records/.test(text)) return 'dataTable';
  if (/modal|dialog|popup/.test(text)) return 'dialog';
  if (/nav|menu|header/.test(text)) return 'navigation';
  if (/form|submit|save|continue/.test(text)) return 'formComponent';
  return 'uiBlock';
}

function getNodeTag(node) {
  if (!node) return 'div';
  if (node.tagName) return String(node.tagName).toLowerCase();
  if (node.tag) return String(node.tag).toLowerCase();
  return 'div';
}

function getNodeText(node) {
  if (!node) return '';
  if (typeof node.text === 'string' && node.text.trim()) return node.text.trim();
  if (typeof node.label === 'string' && node.label.trim()) return node.label.trim();
  if (typeof node.value === 'string' && node.value.trim()) return node.value.trim();
  if (node.id) return node.id;
  if (node.name) return node.name;
  return '';
}

function isDynamicDomId(value) {
  if (value === undefined || value === null) return false;
  const text = String(value).trim();
  if (!text) return false;
  if (/^(mantine|mui|chakra|radix)[-_][a-z0-9]+$/i.test(text)) return true;
  if (/^[_a-z0-9-]+-[a-z0-9]{5,}$/i.test(text) && /(?:mantine|mui|chakra|radix|__)/i.test(text)) return true;
  return false;
}

function sanitizeStableSelector(selector, fallbackTag = 'button') {
  if (!selector || typeof selector !== 'string') return fallbackTag;

  const trimmed = selector.trim();
  if (!trimmed) return fallbackTag;

  const dynamicPattern = /(?:#|\.)?(?:mantine|mui|chakra|radix)[-_][a-z0-9]+|(?:#|\.?)(?:[a-z0-9_-]+)-[a-z0-9]{5,}/i;
  if (!dynamicPattern.test(trimmed)) {
    return trimmed;
  }

  const fallback = fallbackTag && typeof fallbackTag === 'string' ? fallbackTag.toLowerCase() : 'button';
  const sanitized = trimmed
    .replace(/#(?:mantine|mui|chakra|radix)[-_][a-z0-9]+/gi, '')
    .replace(/(?:^|[\s>+~])(?:[a-z0-9_-]+)-[a-z0-9]{5,}(?=[\s>+~]|$)/gi, '$1')
    .replace(/\s+/g, ' ')
    .replace(/\s*([>+~])\s*/g, '$1')
    .trim();

  if (!sanitized || sanitized === '#' || sanitized === '.') return fallback;
  if (sanitized.startsWith('#') || sanitized.startsWith('.')) return fallback;
  return sanitized;
}

function buildSelectorFromNode(node) {
  if (!node) return 'unknown';
  const tag = getNodeTag(node);
  const stableId = node.id && !isDynamicDomId(node.id) ? node.id : null;
  const testId = node['data-testid'] || node['dataTestId'];
  const role = node.role || node['aria-role'];
  const name = node.name || node['data-name'];
  const ariaLabel = node['aria-label'] || node['ariaLabel'];
  const placeholder = node.placeholder || node['data-placeholder'];
  const label = node.label || node.text || null;

  if (testId) return sanitizeStableSelector(`[data-testid="${String(testId).trim()}"]`, tag);

  const semanticParts = [];
  if (role) semanticParts.push(`[role="${String(role).trim()}"]`);
  if (ariaLabel) semanticParts.push(`[aria-label="${String(ariaLabel).trim()}"]`);
  if (name) semanticParts.push(`[name="${String(name).trim()}"]`);
  if (placeholder) semanticParts.push(`[placeholder="${String(placeholder).trim()}"]`);

  if (semanticParts.length > 1) {
    return sanitizeStableSelector(`${tag}${semanticParts.join('')}`, tag);
  }
  if (semanticParts.length === 1) {
    return sanitizeStableSelector(`${tag}${semanticParts[0]}`, tag);
  }
  if (stableId) return sanitizeStableSelector(`#${String(stableId).trim()}`, tag);
  if (label && typeof label === 'string' && label.trim()) return sanitizeStableSelector(`${tag}[placeholder="${label.trim()}"]`, tag);
  return sanitizeStableSelector(tag, tag);
}

function normalizeUiTree(node, parent = null) {
  if (!node || typeof node !== 'object') return null;

  const tag = getNodeTag(node);
  const normalized = {
    tag,
    id: node.id || null,
    name: node.name || null,
    type: node.type || null,
    role: node.role || null,
    label: node.label || null,
    placeholder: node.placeholder || null,
    'data-testid': node['data-testid'] || node['dataTestId'] || null,
    text: getNodeText(node),
    value: node.value || null,
    attributes: node.attributes || {},
    selector: buildSelectorFromNode(node),
    parentId: parent && parent.id ? parent.id : null,
    children: [],
  };

  const children = Array.isArray(node.children) ? node.children : [];
  children.forEach((child) => {
    const childNode = normalizeUiTree(child, normalized);
    if (childNode) {
      normalized.children.push(childNode);
    }
  });

  return normalized;
}

function collectUiControls(node, results = [], parentComponentId = null) {
  if (!node || typeof node !== 'object') return results;

  const tag = getNodeTag(node);
  const interactiveTags = new Set(['input', 'button', 'select', 'textarea', 'a', 'label', 'summary']);
  const semanticTag = interactiveTags.has(tag) || Boolean(node.role) || Boolean(node.onclick);

  if (semanticTag) {
    const controlType = tag === 'input'
      ? (node.type || 'text')
      : tag === 'button'
        ? 'button'
        : tag === 'select'
          ? 'select'
          : tag === 'textarea'
            ? 'textarea'
            : tag === 'a'
              ? 'link'
              : 'field';

    results.push({
      controlId: `control-${node.id || node.name || node.selector || results.length}`,
      tag,
      controlType,
      label: node.label || node.name || node.placeholder || node.text || '',
      name: node.name || null,
      placeholder: node.placeholder || null,
      value: node.value || null,
      selector: buildSelectorFromNode(node),
      role: node.role || null,
      parentComponentId,
      interactive: true,
    });
  }

  (node.children || []).forEach((child) => collectUiControls(child, results, parentComponentId));
  return results;
}

function buildUiTreeFromNode(node, depth = 0, path = '') {
  if (!node || typeof node !== 'object') return null;

  const tag = getNodeTag(node);
  const thisPath = path || `/${tag}`;
  const children = Array.isArray(node.children) ? node.children.map((child, index) => buildUiTreeFromNode(child, depth + 1, `${thisPath}/${index + 1}`)).filter(Boolean) : [];
  const stableFallbackId = `${tag}-${depth}-${thisPath.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'node'}`;

  return {
    id: node.id && !isDynamicDomId(node.id) ? node.id : stableFallbackId,
    tag,
    path: thisPath,
    depth,
    name: node.name || null,
    type: node.type || null,
    role: node.role || null,
    label: node.label || node.text || node.name || null,
    selector: buildSelectorFromNode(node),
    text: getNodeText(node),
    interactive: ['input', 'button', 'select', 'textarea', 'a', 'label', 'summary'].includes(tag) || Boolean(node.role),
    semanticName: inferSemanticName(node),
    children,
  };
}

function buildUiStructureModel(input = {}) {
  const source = input && input.page ? input : { page: input.page || {}, elements: Array.isArray(input.elements) ? input.elements : (Array.isArray(input.regions) ? input.regions : [input]) };

  const resolvedPage = source.page || {};
  const rootNode = normalizeUiTree({
    tag: 'body',
    id: 'page-root',
    children: Array.isArray(source.elements) ? source.elements : [],
  });

  const regions = [];
  const components = [];
  const controls = [];
  const rootChildren = rootNode ? rootNode.children : [];

  const collectNodes = (node, parentId = null, depth = 0) => {
    const tag = getNodeTag(node);
    const isRegionTag = ['header', 'nav', 'main', 'aside', 'section', 'footer', 'article', 'dialog', 'table', 'ul', 'ol', 'form'].includes(tag);
    if (isRegionTag) {
      const region = {
        regionId: `region-${node.id || node.name || tag || regions.length}`,
        type: tag,
        label: node.label || node.id || node.name || inferSemanticName(node),
        role: node.role || null,
        selector: buildSelectorFromNode(node),
        parentId,
        visible: true,
      };
      regions.push(region);
      parentId = region.regionId;
    }

    if (tag === 'form' || /form|table|list|grid|panel|card|dialog/.test(inferSemanticName(node))) {
      const component = {
        componentId: `component-${node.id || node.name || tag || components.length}`,
        type: tag,
        semanticName: inferSemanticName(node),
        selector: buildSelectorFromNode(node),
        parentRegionId: parentId,
        children: [],
      };
      components.push(component);
      parentId = component.componentId;
    }

    if (tag === 'form' || tag === 'section' || tag === 'main' || tag === 'article' || tag === 'div') {
      const childControls = collectUiControls(node, [], parentId);
      if (childControls.length) {
        controls.push(...childControls);
      }
    }

    (node.children || []).forEach((child) => collectNodes(child, parentId, depth + 1));
  };

  rootChildren.forEach((child) => collectNodes(child));

  const page = {
    pageId: resolvedPage.pageId || 'page-1',
    url: resolvedPage.url || '',
    title: resolvedPage.title || '',
    viewport: resolvedPage.viewport || { width: 1440, height: 900 },
    timestamp: resolvedPage.timestamp || new Date().toISOString(),
    status: resolvedPage.status || 'ready',
  };

  const tree = rootNode ? buildUiTreeFromNode(rootNode, 0, '/body') : { tag: 'body', path: '/body', depth: 0, children: [] };
  const semanticSummary = {
    primaryRegions: regions.slice(0, 4).map((region) => region.label || region.type),
    primaryComponents: components.slice(0, 4).map((component) => component.semanticName || component.type),
    interactiveControls: controls.slice(0, 6).map((control) => `${control.tag}:${control.label || control.controlType || 'field'}`),
  };

  return {
    page,
    regions: Array.from(new Map(regions.map((region) => [region.regionId, region])).values()),
    components: Array.from(new Map(components.map((component) => [component.componentId, component])).values()),
    controls: Array.from(new Map(controls.map((control) => [control.controlId, control])).values()),
    tree,
    semanticSummary,
    counts: {
      regions: regions.length,
      components: components.length,
      controls: controls.length,
    },
  };
}

function normalizeDiffKey(entry) {
  if (!entry || typeof entry !== 'object') return 'unknown';
  const candidate = [
    entry.regionId,
    entry.componentId,
    entry.controlId,
    entry.id,
    entry.selector,
    entry.label,
    entry.semanticName,
    entry.name,
    entry.type,
    entry.tag,
    entry.controlType,
  ].find((value) => value !== undefined && value !== null && String(value).trim());

  return candidate ? String(candidate) : 'unknown';
}

function formatDiffLabel(entry) {
  if (!entry || typeof entry !== 'object') return 'ui element';
  return [
    entry.label,
    entry.semanticName,
    entry.name,
    entry.type,
    entry.tag,
    entry.controlType,
    entry.selector,
  ].find((value) => value !== undefined && value !== null && String(value).trim()) || 'ui element';
}

function buildSnapshotDiffSummary(beforeUi = {}, afterUi = {}) {
  const before = beforeUi && beforeUi.page ? beforeUi : { regions: [], components: [], controls: [], tree: null };
  const after = afterUi && afterUi.page ? afterUi : { regions: [], components: [], controls: [], tree: null };

  const beforeRegions = Array.isArray(before.regions) ? before.regions : [];
  const beforeComponents = Array.isArray(before.components) ? before.components : [];
  const beforeControls = Array.isArray(before.controls) ? before.controls : [];
  const afterRegions = Array.isArray(after.regions) ? after.regions : [];
  const afterComponents = Array.isArray(after.components) ? after.components : [];
  const afterControls = Array.isArray(after.controls) ? after.controls : [];

  const buildDiffBuckets = (beforeItems, afterItems, groupName) => {
    const beforeMap = new Map(beforeItems.map((entry) => [normalizeDiffKey(entry), entry]));
    const afterMap = new Map(afterItems.map((entry) => [normalizeDiffKey(entry), entry]));

    const changed = [];
    const added = [];
    const removed = [];

    afterItems.forEach((entry) => {
      const key = normalizeDiffKey(entry);
      const beforeEntry = beforeMap.get(key);
      if (!beforeEntry) {
        added.push({ key, value: entry });
        return;
      }

      const beforeText = JSON.stringify(beforeEntry);
      const afterText = JSON.stringify(entry);
      if (beforeText !== afterText) {
        changed.push({ key, before: beforeEntry, after: entry });
      }
    });

    beforeItems.forEach((entry) => {
      const key = normalizeDiffKey(entry);
      if (!afterMap.has(key)) {
        removed.push({ key, value: entry });
      }
    });

    return {
      changed: changed.map((item) => ({
        key: item.key,
        label: formatDiffLabel(item.after || item.before),
        before: item.before,
        after: item.after,
      })),
      added: added.map((item) => ({
        key: item.key,
        label: formatDiffLabel(item.value),
        value: item.value,
      })),
      removed: removed.map((item) => ({
        key: item.key,
        label: formatDiffLabel(item.value),
        value: item.value,
      })),
      groupName,
    };
  };

  const regionDiff = buildDiffBuckets(beforeRegions, afterRegions, 'regions');
  const componentDiff = buildDiffBuckets(beforeComponents, afterComponents, 'components');
  const controlDiff = buildDiffBuckets(beforeControls, afterControls, 'controls');

  const changedRegions = [...regionDiff.changed, ...regionDiff.added, ...regionDiff.removed];
  const changedComponents = [...componentDiff.changed, ...componentDiff.added, ...componentDiff.removed];
  const changedControls = [...controlDiff.changed, ...controlDiff.added, ...controlDiff.removed];

  const allChangedItems = [
    ...changedRegions,
    ...changedComponents,
    ...changedControls,
  ];

  const summaryParts = allChangedItems.slice(0, 8).map((item) => {
    const label = item && item.label ? String(item.label) : 'ui element';
    return label;
  });

  return {
    before: before,
    after: after,
    changedRegions: changedRegions.map((item) => item.label),
    addedRegions: regionDiff.added.map((item) => item.label),
    removedRegions: regionDiff.removed.map((item) => item.label),
    changedComponents: changedComponents.map((item) => item.label),
    addedComponents: componentDiff.added.map((item) => item.label),
    removedComponents: componentDiff.removed.map((item) => item.label),
    changedControls: changedControls.map((item) => item.label),
    addedControls: controlDiff.added.map((item) => item.label),
    removedControls: controlDiff.removed.map((item) => item.label),
    summary: summaryParts.length ? summaryParts.join(' • ') : '无结构变更',
    hasChanges: summaryParts.length > 0,
  };
}

function buildApiChains(actions, requests) {
  const safeActions = Array.isArray(actions) ? actions.filter(Boolean) : [];
  const safeRequests = Array.isArray(requests) ? requests.filter(Boolean) : [];

  const chains = safeActions.map((action) => {
    const actionId = action.id || null;
    const requestsForAction = safeRequests.filter((request) => {
      const requestActionId = request.matchedActionId || request.actionId || null;
      return Boolean(actionId) && requestActionId === actionId;
    }).map((request) => {
      const detail = buildRequestDetail(action, request);
      return {
        ...request,
        matchReason: request.classification || 'background',
        detail,
      };
    });

    const directRequestCount = requestsForAction.filter((request) => request.classification === 'direct').length;
    const indirectRequestCount = requestsForAction.filter((request) => request.classification === 'indirect').length;
    const backgroundRequestCount = requestsForAction.filter((request) => request.classification === 'background').length;
    const confidence = requestsForAction.length
      ? Math.min(1, requestsForAction.reduce((sum, request) => sum + (Number(request.confidence) || 0), 0) / requestsForAction.length)
      : 0;

    return {
      actionId,
      actionType: action.type || 'action',
      selector: action.target && action.target.selector ? action.target.selector : null,
      url: action.url || '',
      timestamp: action.timestamp || new Date().toISOString(),
      requests: requestsForAction,
      directRequestCount,
      indirectRequestCount,
      backgroundRequestCount,
      confidence,
      requestIds: requestsForAction.map((request) => request.id || null).filter(Boolean),
      summary: `${directRequestCount} direct / ${indirectRequestCount} indirect / ${backgroundRequestCount} background`,
    };
  }).filter((chain) => chain.requests.length > 0);

  return chains;
}

function getSelectorFromAction(action) {
  if (!action) return 'unknown';
  const rawSelector = action.target && action.target.selector ? action.target.selector : action.selector;
  if (rawSelector) {
    const fallbackTag = action.target && action.target.tag ? action.target.tag : action.type === 'input' ? 'input' : action.type === 'click' ? 'button' : 'div';
    return sanitizeStableSelector(rawSelector, fallbackTag);
  }
  return action.type || 'unknown';
}

function normalizeGeneratedScriptActions(actions) {
  const merged = coalesceInputActions(Array.isArray(actions) ? actions.filter(Boolean) : []);
  const finalActions = [];
  const lastInputBySelector = new Map();

  merged.forEach((action) => {
    if (!action || typeof action !== 'object') return;

    if (action.type === 'input') {
      const selector = getSelectorFromAction(action);
      const value = action.target && action.target.value != null ? String(action.target.value) : '';
      const previous = lastInputBySelector.get(selector);

      if (previous && previous.value === value) {
        const previousIndex = finalActions.lastIndexOf(previous);
        if (previousIndex !== -1) {
          finalActions[previousIndex] = action;
        } else {
          finalActions.push(action);
        }
        lastInputBySelector.set(selector, action);
        return;
      }

      finalActions.push(action);
      lastInputBySelector.set(selector, action);
      return;
    }

    finalActions.push(action);
  });

  return finalActions.filter((action) => {
    if (!action || typeof action !== 'object') return false;
    if (action.type === 'input') {
      const value = action.target && action.target.value != null ? String(action.target.value) : '';
      return value.trim().length > 0;
    }
    return true;
  });
}

function buildGeneratedScript(actions, requests) {
  const safeActions = normalizeGeneratedScriptActions(actions);
  const safeRequests = Array.isArray(requests) ? requests.filter(Boolean) : [];

  return safeActions.map((action, index) => {
    const selector = getSelectorFromAction(action);
    const actionType = action.type || 'action';
    const directRelatedApiIds = Array.isArray(action.relatedApiIds) ? action.relatedApiIds.filter(Boolean) : [];
    const matchedRelatedApiIds = safeRequests
      .filter((request) => {
        const requestActionId = request.matchedActionId || request.actionId || null;
        return requestActionId && action.id && requestActionId === action.id;
      })
      .map((request) => request.id || null)
      .filter(Boolean);
    const relatedApiIds = [...new Set([...directRelatedApiIds, ...matchedRelatedApiIds])];

    const value = action.target && action.target.value ? action.target.value : null;
    const description = actionType === 'click'
      ? `Click ${selector}`
      : actionType === 'input'
        ? `Fill ${selector} with ${value || 'value'}`
        : `Interact with ${selector}`;

    return {
      step: index + 1,
      id: action.id || `step-${index + 1}`,
      type: actionType,
      selector,
      description,
      url: action.url || '',
      value,
      beforeSnapshot: action.beforeSnapshot || null,
      afterSnapshot: action.afterSnapshot || null,
      relatedApiIds,
      relatedApi: [
        ...safeRequests.filter((request) => {
          const requestActionId = request.matchedActionId || request.actionId || null;
          return requestActionId && action.id && requestActionId === action.id;
        }),
        ...(Array.isArray(action.relatedApi) ? action.relatedApi : []),
      ],
      expectedResult: relatedApiIds.length ? `Expect API calls: ${relatedApiIds.join(', ')}` : 'No immediate API call expected',
    };
  });
}

function buildFlowScriptBlocks(steps) {
  const blocks = [];
  let currentBlock = [];
  let lastTime = null;
  let lastUrl = null;

  const describePageFlow = (stepsForBlock) => {
    const semanticHints = (stepsForBlock || []).flatMap((step) => {
      const labels = [];
      const selector = step && step.selector ? String(step.selector) : '';
      const value = step && step.value ? String(step.value) : '';
      const type = step && step.type ? String(step.type) : '';

      if (type === 'input') {
        labels.push('fill');
        if (selector) labels.push(selector);
        if (value) labels.push(value);
      }

      if (type === 'click') {
        labels.push('click');
        if (selector) labels.push(selector);
      }

      return labels;
    });

    const text = semanticHints.join(' ').toLowerCase();

    if (/register|signup|sign up|create account|new account/.test(text)) return '注册流程';
    if (/login|sign in|signin|auth|email|password/.test(text)) return '登录流程';
    if (/search|find|query|filter|lookup|match/.test(text)) return '搜索筛选流程';
    if (/submit|save|confirm|continue|apply|next|send|create record|new record|add record/.test(text)) return '创建记录流程';
    if (/checkout|order|pay|purchase|submit order|place order/.test(text)) return '提交订单流程';
    if (/select|choose|pick|category|option/.test(text)) return '选择流程';

    const urls = [...new Set((stepsForBlock || [])
      .map((step) => step && step.url ? String(step.url) : '')
      .filter(Boolean))];

    if (!urls.length) return '页面流程';

    const normalized = urls.map((url) => {
      try {
        const parsed = new URL(url);
        return parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : parsed.hostname;
      } catch (error) {
        return normalizeUrl(url) || url;
      }
    });

    return normalized.length === 1
      ? `页面流程: ${normalized[0]}`
      : `页面流程: ${normalized.slice(0, 3).join(' -> ')}`;
  };

  const flushBlock = () => {
    if (!currentBlock.length) return;
    blocks.push({
      type: 'business-flow',
      steps: currentBlock,
      apiIds: [...new Set(currentBlock.flatMap((step) => Array.isArray(step.relatedApiIds) ? step.relatedApiIds : []))],
      title: describePageFlow(currentBlock),
    });
    currentBlock = [];
    lastTime = null;
    lastUrl = null;
  };

  const sameHost = (left, right) => {
    if (!left || !right) return false;
    try {
      const a = new URL(left);
      const b = new URL(right);
      return a.hostname === b.hostname;
    } catch (error) {
      return normalizeUrl(left) === normalizeUrl(right) || normalizeUrl(left).split('/')[0] === normalizeUrl(right).split('/')[0];
    }
  };

  steps.forEach((step) => {
    if (!step || typeof step !== 'object') return;

    const stepTime = safeTime(step.timestamp);
    const stepUrl = step.url || '';
    const relatedApiIds = Array.isArray(step.relatedApiIds) ? step.relatedApiIds : [];
    const existingApiIds = currentBlock.flatMap((entry) => Array.isArray(entry.relatedApiIds) ? entry.relatedApiIds : []);
    const samePage = !stepUrl || !lastUrl || stepUrl === lastUrl || sameHost(stepUrl, lastUrl);
    const timeGap = Number.isFinite(lastTime) && Number.isFinite(stepTime) ? stepTime - lastTime : Number.POSITIVE_INFINITY;
    const sharedApi = relatedApiIds.some((apiId) => existingApiIds.includes(apiId));
    const sameBusinessFlow = !currentBlock.length || samePage || timeGap <= 20000 || sharedApi;

    if (sameBusinessFlow) {
      currentBlock.push(step);
      lastTime = stepTime;
      lastUrl = stepUrl;
      return;
    }

    flushBlock();
    currentBlock.push(step);
    lastTime = stepTime;
    lastUrl = stepUrl;
  });

  flushBlock();
  return blocks;
}

function buildScriptSnippet(actions, requests) {
  const steps = buildGeneratedScript(actions, requests);
  if (!steps.length) return '';

  return buildFlowScriptBlocks(steps).map((block) => {
    const visitedUrls = new Set();
    const body = block.steps.flatMap((step) => {
      const selectorText = JSON.stringify(step.selector || 'unknown');
      const lines = [];
      const stepUrl = step.url || '';
      if (stepUrl && !visitedUrls.has(stepUrl)) {
        visitedUrls.add(stepUrl);
        lines.push(`await page.goto(${JSON.stringify(stepUrl)});`);
      }

      if (step.type === 'click') {
        lines.push(`await page.click(${selectorText});`);
      } else if (step.type === 'input') {
        lines.push(`await page.fill(${selectorText}, ${JSON.stringify(step.value || '')});`);
      } else {
        lines.push(`await page.locator(${selectorText}).click();`);
      }

      return lines;
    }).join('\n');

    const apiComment = block.apiIds.length ? `\n// linked APIs: ${block.apiIds.join(', ')}` : '';
    const header = `// ${block.title || '页面流程'}${block.apiIds.length ? ` (${block.apiIds.join(', ')})` : ''}`;
    return `${header}\n${body}${apiComment}`;
  }).join('\n\n');
}

function buildPlaywrightSpec(actions, requests) {
  const steps = buildGeneratedScript(actions, requests);
  const scriptBody = buildFlowScriptBlocks(steps).map((block) => {
    const visitedUrls = new Set();
    const body = block.steps.flatMap((step) => {
      const selectorText = JSON.stringify(step.selector || 'unknown');
      const lines = [];
      const stepUrl = step.url || '';
      if (stepUrl && !visitedUrls.has(stepUrl)) {
        visitedUrls.add(stepUrl);
        lines.push(`  await page.goto(${JSON.stringify(stepUrl)});`);
      }

      if (step.type === 'click') {
        lines.push(`  await page.click(${selectorText});`);
      } else if (step.type === 'input') {
        lines.push(`  await page.fill(${selectorText}, ${JSON.stringify(step.value || '')});`);
      } else {
        lines.push(`  await page.locator(${selectorText}).click();`);
      }

      return lines;
    }).join('\n');

    const apiComment = block.apiIds.length ? `\n  // linked APIs: ${block.apiIds.join(', ')}` : '';
    return `${body}${apiComment}`;
  }).join('\n\n');

  return [
    'const { test, expect } = require("@playwright/test");',
    '',
    'test("recorded flow", async ({ page }) => {',
    '  await page.goto("https://example.com");',
    scriptBody || '  // no actions captured',
    '  await expect(page).toBeTruthy();',
    '});',
    '',
    '// generated trace metadata: this spec preserves direct / indirect / background API linkage',
  ].join('\n');
}

function buildActionChainHtml(report, sessionId) {
  const blocks = (report || []).map((chain) => {
    const requestBlocks = (chain.requests || []).map((requestEntry) => {
      const detail = requestEntry.detail || {};
      const status = requestEntry.classification || 'background';
      const paramsMarkup = (detail.parameterMatches || []).length
        ? `<ul>${(detail.parameterMatches || []).map((entry) => `<li>${entry.key}: ${entry.value}</li>`).join('')}</ul>`
        : '<p>No parameter overlap</p>';

      return `
        <div class="api-card">
          <h4>${requestEntry.method || 'GET'} ${requestEntry.url || ''}</h4>
          <p><strong>Classification:</strong> ${status}</p>
          <p><strong>Confidence:</strong> ${Math.round((Number(requestEntry.confidence) || 0) * 100)}%</p>
          <p><strong>Why:</strong> ${detail.summary || 'No reason recorded'}</p>
          <div class="param-box">
            <strong>Parameter matches</strong>
            ${paramsMarkup}
          </div>
        </div>
      `;
    }).join('');

    return `
      <section class="chain-block">
        <h3>Action ${chain.actionId || 'unknown'}: ${chain.actionType || 'action'}</h3>
        <p><strong>Selector:</strong> ${chain.selector || 'unknown'}</p>
        <p><strong>Summary:</strong> ${chain.detailSummary || chain.summary || 'No chain summary'}</p>
        ${requestBlocks || '<p>No linked requests</p>'}
      </section>
    `;
  }).join('');

  return `
<html>
  <head>
    <meta charset="utf-8" />
    <title>Action API Chain Report ${sessionId}</title>
    <style>
      body { font-family: Arial, sans-serif; margin: 24px; color: #1f2937; }
      h1 { margin-bottom: 12px; }
      .chain-block { border: 1px solid #d1d5db; border-radius: 10px; margin-bottom: 18px; padding: 14px; }
      .api-card { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px 12px; margin-top: 10px; }
      .param-box { margin-top: 8px; }
      ul { margin: 8px 0 0 18px; }
      p { margin: 6px 0; }
    </style>
  </head>
  <body>
    <h1>Action API Chain Report</h1>
    <p><strong>Session:</strong> ${sessionId}</p>
    ${blocks || '<p>No action chain data available.</p>'}
  </body>
</html>
  `;
}

function compactText(value, maxLength = 240) {
  if (value === undefined || value === null) return '';
  const next = String(value).replace(/\s+/g, ' ').trim();
  return next.length > maxLength ? `${next.slice(0, maxLength - 1)}…` : next;
}

function compactSnapshotForExport(snapshot, maxElements = 6) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const compact = {
    id: snapshot.id || null,
    label: snapshot.label || 'snapshot',
    timestamp: snapshot.timestamp || null,
    url: snapshot.url || '',
    title: snapshot.title || '',
    summary: compactText(snapshot.summary || snapshot.text || '', 240),
    textPreview: compactText(snapshot.text || '', 240),
  };

  if (snapshot.structuredDomSummary && typeof snapshot.structuredDomSummary === 'object') {
    const domSummary = snapshot.structuredDomSummary;
    const uiStructure = domSummary.uiStructure || null;
    compact.structuredDomSummary = {
      root: domSummary.root || null,
      counts: domSummary.counts || null,
      textPreview: compactText(domSummary.textPreview || '', 220),
      elements: Array.isArray(domSummary.elements)
        ? domSummary.elements.slice(0, maxElements).map((element) => ({
            tag: element && element.tag ? element.tag : null,
            id: element && element.id ? element.id : null,
            name: element && element.name ? element.name : null,
            type: element && element.type ? element.type : null,
            role: element && element.role ? element.role : null,
            text: compactText(element && (element.text || element.id || element.name || ''), 80),
            interactive: !!(element && element.interactive),
          }))
        : [],
      uiStructure: uiStructure ? {
        page: uiStructure.page || null,
        counts: uiStructure.counts || null,
        semanticSummary: uiStructure.semanticSummary || null,
      } : null,
    };
  } else if (Array.isArray(snapshot.domSummary)) {
    compact.domSummary = snapshot.domSummary.slice(0, maxElements).map((element) => ({
      tag: element && element.tag ? element.tag : null,
      id: element && element.id ? element.id : null,
      name: element && element.name ? element.name : null,
      type: element && element.type ? element.type : null,
      text: compactText(element && (element.text || element.id || element.name || ''), 80),
      interactive: !!(element && element.interactive),
    }));
  }

  return compact;
}

function compactActionForExport(action) {
  if (!action || typeof action !== 'object') return action;

  const compact = { ...action };
  delete compact.beforeSnapshot;
  delete compact.afterSnapshot;
  if (action.beforeSnapshot) {
    compact.beforeSnapshotSummary = compactSnapshotForExport(action.beforeSnapshot);
  }
  if (action.afterSnapshot) {
    compact.afterSnapshotSummary = compactSnapshotForExport(action.afterSnapshot);
  }

  return compact;
}

function compactRequestForExport(request) {
  if (!request || typeof request !== 'object') return request;
  const compact = { ...request };
  const removeKeys = ['requestBody', 'responseBody', 'headers', 'body', 'payload'];
  removeKeys.forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(compact, key) && typeof compact[key] === 'string') {
      compact[key] = compactText(compact[key], 400);
    }
  });
  return compact;
}

const RECORD_EXPORT_MODES = {
  ultra: {
    label: '超极简 JSON',
    includeSnapshots: false,
    includeDomSummary: false,
    includeBeforeAfter: false,
    includeResponseBodies: false,
    includeTraces: false,
    includeApiChains: false,
    includeGeneratedScript: false,
    includeScript: false,
    includePlaywrightSpec: false,
    maxSnapshotElements: 0,
    maxTextLength: 80,
  },
  minimal: {
    label: '最小 JSON',
    includeSnapshots: false,
    includeDomSummary: false,
    includeBeforeAfter: false,
    includeResponseBodies: false,
    includeTraces: false,
    includeApiChains: true,
    includeGeneratedScript: true,
    includeScript: true,
    includePlaywrightSpec: true,
    maxSnapshotElements: 0,
    maxTextLength: 120,
  },
  balanced: {
    label: '中等 JSON',
    includeSnapshots: true,
    includeDomSummary: true,
    includeBeforeAfter: true,
    includeResponseBodies: false,
    includeTraces: true,
    includeApiChains: true,
    includeGeneratedScript: true,
    includeScript: true,
    includePlaywrightSpec: true,
    maxSnapshotElements: 6,
    maxTextLength: 240,
  },
  debug: {
    label: '完整调试 JSON',
    includeSnapshots: true,
    includeDomSummary: true,
    includeBeforeAfter: true,
    includeResponseBodies: true,
    includeTraces: true,
    includeApiChains: true,
    includeGeneratedScript: true,
    includeScript: true,
    includePlaywrightSpec: true,
    maxSnapshotElements: 20,
    maxTextLength: 2000,
  },
};

function normalizeRecordExportMode(mode) {
  const key = String(mode || 'balanced').toLowerCase();
  if (key === 'ultra' || key === 'super-minimal' || key === 'superminimal' || key === 'extreme' || key === 'tiny') return 'ultra';
  if (key === 'minimal' || key === 'min') return 'minimal';
  if (key === 'debug' || key === 'full' || key === 'verbose') return 'debug';
  return 'balanced';
}

function buildExportBundle(data = {}, mode = 'balanced') {
  const sessionId = data.sessionId || `record-${Date.now()}`;
  const exportMode = normalizeRecordExportMode(mode || data.exportMode || data.recordMode);
  const profile = RECORD_EXPORT_MODES[exportMode] || RECORD_EXPORT_MODES.balanced;

  function applyTextLimit(value, maxLength = profile.maxTextLength) {
    if (value === undefined || value === null) return '';
    const text = String(value).replace(/\s+/g, ' ').trim();
    if (!text) return '';
    return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
  }

  const actions = Array.isArray(data.actions)
    ? data.actions.map((action) => {
        const compact = compactActionForExport(action);
        if (!profile.includeBeforeAfter) {
          delete compact.beforeSnapshotSummary;
          delete compact.beforeSnapshot;
          delete compact.afterSnapshotSummary;
          delete compact.afterSnapshot;
        }
        return compact;
      })
    : [];

  const requests = Array.isArray(data.requests)
    ? data.requests.map((request) => {
        const compact = compactRequestForExport(request);
        if (!profile.includeResponseBodies && compact.responseBody) {
          compact.responseBody = applyTextLimit(compact.responseBody, 120);
        }
        return compact;
      })
    : [];

  const snapshots = Array.isArray(data.snapshots)
    ? data.snapshots.map((snapshot) => {
        if (!profile.includeSnapshots) return null;
        const compact = compactSnapshotForExport(snapshot, profile.maxSnapshotElements);
        if (!profile.includeDomSummary && compact && compact.structuredDomSummary) {
          compact.structuredDomSummary = {
            root: compact.structuredDomSummary.root || null,
            counts: compact.structuredDomSummary.counts || null,
            textPreview: compact.structuredDomSummary.textPreview || '',
            uiStructure: compact.structuredDomSummary.uiStructure || null,
            elements: [],
          };
        }
        return compact;
      }).filter(Boolean)
    : [];

  const traces = profile.includeTraces && Array.isArray(data.traces) ? data.traces : [];
  const apiChains = profile.includeApiChains && Array.isArray(data.apiChains) ? data.apiChains : [];

  const safeData = {
    sessionId,
    url: data.url || '',
    note: data.note || '',
    createdAt: data.createdAt || new Date().toISOString(),
    status: data.status || 'stopped',
    exportMode,
    exportProfile: profile.label,
  };

  if (exportMode === 'ultra') {
    safeData.actions = actions.map((action) => ({
      id: action.id,
      type: action.type,
      timestamp: action.timestamp,
      url: action.url,
      target: action.target && {
        selector: action.target.selector,
        text: action.target.text,
        value: action.target.value,
      },
      value: action.value || (action.target && action.target.value) || '',
    }));
    safeData.requests = requests.map((request) => ({
      id: request.id,
      method: request.method,
      url: request.url,
      statusCode: request.statusCode,
      classification: request.classification,
      matchedActionId: request.matchedActionId,
      confidence: request.confidence,
      startedAt: request.startedAt,
      duration: request.duration,
    }));
  } else {
    safeData.actions = actions;
    safeData.requests = requests;
    safeData.snapshots = snapshots;
    safeData.traces = traces;
    safeData.apiChains = apiChains;
    safeData.generatedScript = Array.isArray(data.generatedScript) ? data.generatedScript : [];
    safeData.script = typeof data.script === 'string' ? data.script : '';
    safeData.playwrightSpec = typeof data.playwrightSpec === 'string' ? data.playwrightSpec : buildPlaywrightSpec(data.actions || [], data.requests || []);
  }

  if (exportMode === 'minimal') {
    safeData.snapshots = [];
    safeData.traces = [];
    safeData.apiChains = Array.isArray(data.apiChains) ? data.apiChains.slice(0, 4) : [];
    safeData.requests = safeData.requests.map((request) => ({
      id: request.id,
      method: request.method,
      url: request.url,
      statusCode: request.statusCode,
      classification: request.classification,
      matchedActionId: request.matchedActionId,
      confidence: request.confidence,
      startedAt: request.startedAt,
      duration: request.duration,
    }));
    safeData.actions = safeData.actions.map((action) => ({
      id: action.id,
      type: action.type,
      timestamp: action.timestamp,
      url: action.url,
      target: action.target,
      value: action.value || action.target && action.target.value,
    }));
  }

  const jsonContent = JSON.stringify(safeData, null, 2);
  const jsonFileName = `${sessionId}-${exportMode}-session.json`;
  const specFileName = `${sessionId}-${exportMode}-session.spec.js`;
  const htmlFileName = `${sessionId}-${exportMode}-chain-report.html`;
  const specContent = safeData.playwrightSpec || buildPlaywrightSpec(safeData.actions, safeData.requests);
  const report = buildActionChainReport(safeData.actions, safeData.requests);
  const htmlContent = buildActionChainHtml(report, sessionId);

  return {
    sessionId,
    exportMode,
    jsonFileName,
    specFileName,
    htmlFileName,
    jsonContent,
    specContent,
    htmlContent,
    files: {
      json: jsonFileName,
      spec: specFileName,
      html: htmlFileName,
    },
  };
}

module.exports = {
  correlateRequests,
  classifySingleRequest,
  getDomainMatchScore,
  normalizeUrl,
  safeTime,
  shouldAcceptRecordPayload,
  dedupeRecordEntries,
  coalesceInputActions,
  mergeRecordPayload,
  buildActionTrace,
  buildUiStructureModel,
  buildSnapshotDiffSummary,
  buildApiChains,
  buildActionChainReport,
  buildGeneratedScript,
  buildScriptSnippet,
  buildPlaywrightSpec,
  buildActionChainHtml,
  buildExportBundle,
  buildSelectorFromNode,
  sanitizeStableSelector,
  isDynamicDomId,
};
