const assert = require('assert');
const { correlateRequests, buildApiChains, buildActionChainReport, buildExportBundle, buildGeneratedScript, coalesceInputActions, buildUiStructureModel, buildSnapshotDiffSummary } = require('../../src/shared/record-correlation.js');

const actions = [
  {
    id: 'a1',
    type: 'click',
    timestamp: '2026-10-30T12:00:00.000Z',
    url: 'https://app.example.com/dashboard'
  },
  {
    id: 'a2',
    type: 'input',
    timestamp: '2026-10-30T12:00:04.000Z',
    url: 'https://app.example.com/search'
  }
];

const requests = [
  {
    id: 'r1',
    method: 'POST',
    url: 'https://app.example.com/api/login',
    startedAt: '2026-10-30T12:00:00.300Z'
  },
  {
    id: 'r2',
    method: 'POST',
    url: 'https://tracking.example.net/collect',
    startedAt: '2026-10-30T12:00:03.500Z'
  },
  {
    id: 'r3',
    method: 'GET',
    url: 'https://app.example.com/api/search?q=abc',
    startedAt: '2026-10-30T12:00:06.500Z'
  }
];

const correlated = correlateRequests(actions, requests);

assert.strictEqual(correlated[0].classification, 'direct');
assert.strictEqual(correlated[0].actionId, 'a1');
assert.strictEqual(correlated[1].classification, 'background');
assert.strictEqual(correlated[2].classification, 'direct');
assert.strictEqual(correlated[2].actionId, 'a2');

const nearAction = [
  {
    id: 'b1',
    type: 'click',
    timestamp: '2026-10-30T12:00:00.000Z',
    url: 'https://app.example.com/dashboard',
    target: { selector: '[data-testid="submit-order"]', text: 'Submit Order' }
  }
];

const nearRequests = [
  {
    id: 'b1-r1',
    method: 'POST',
    url: 'https://app.example.com/api/order/submit?customerId=42',
    startedAt: '2026-10-30T12:00:03.900Z'
  },
  {
    id: 'b1-r2',
    method: 'GET',
    url: 'https://example.com/ads',
    startedAt: '2026-10-30T12:00:04.100Z'
  }
];

const nearCorrelated = correlateRequests(nearAction, nearRequests);
assert.strictEqual(nearCorrelated[0].classification, 'direct');
assert.strictEqual(nearCorrelated[0].actionId, 'b1');
assert.strictEqual(nearCorrelated[1].classification, 'background');

const semanticActions = [
  {
    id: 'c1',
    type: 'click',
    timestamp: '2026-10-30T12:10:00.000Z',
    url: 'https://app.example.com/search',
    target: { selector: '[data-testid="search-btn"]', text: 'Search Users' }
  }
];

const semanticRequests = [
  {
    id: 'c1-r1',
    method: 'GET',
    url: 'https://app.example.com/api/search?query=alice',
    startedAt: '2026-10-30T12:10:01.200Z'
  },
  {
    id: 'c1-r2',
    method: 'GET',
    url: 'https://app.example.com/assets/statics.js',
    startedAt: '2026-10-30T12:10:02.200Z'
  }
];

const semanticCorrelated = correlateRequests(semanticActions, semanticRequests);
assert.strictEqual(semanticCorrelated[0].classification, 'direct');
assert.strictEqual(semanticCorrelated[0].matchedActionId, 'c1');
assert.strictEqual(semanticCorrelated[1].classification, 'background');

const grouped = require('../../src/shared/record-correlation.js').buildApiChains(semanticActions, semanticCorrelated);
assert.strictEqual(grouped[0].actionId, 'c1');
assert.strictEqual(grouped[0].directRequestCount, 1);
assert.strictEqual(grouped[0].backgroundRequestCount, 0);
assert.ok(grouped[0].confidence > 0.4);

const actionDetail = buildActionChainReport(semanticActions, semanticCorrelated);
assert.strictEqual(actionDetail.length, 1);
assert.ok(actionDetail[0].requests[0].detail.summary.includes('search') || actionDetail[0].requests[0].detail.summary.includes('api'));
assert.ok(Array.isArray(actionDetail[0].requests[0].detail.parameterMatches));

const htmlReport = buildExportBundle({
  sessionId: 'chain-001',
  actions: semanticActions,
  requests: semanticCorrelated,
  snapshots: [],
  script: 'await page.click("[data-testid=\\"search-btn\\"]");',
}).htmlContent;
assert.ok(htmlReport.includes('<html'));
assert.ok(htmlReport.includes('Action API Chain'));

const emailDraft = [
  {
    id: 'email-1',
    type: 'input',
    timestamp: '2026-10-30T12:00:00.000Z',
    target: { selector: '#email', value: 'a' }
  },
  {
    id: 'email-2',
    type: 'input',
    timestamp: '2026-10-30T12:00:00.250Z',
    target: { selector: '#email', value: 'al' }
  },
  {
    id: 'email-3',
    type: 'input',
    timestamp: '2026-10-30T12:00:00.500Z',
    target: { selector: '#email', value: 'ali' }
  },
  {
    id: 'email-4',
    type: 'input',
    timestamp: '2026-10-30T12:00:01.000Z',
    target: { selector: '#email', value: 'alice@example.com' }
  },
  {
    id: 'click-1',
    type: 'click',
    timestamp: '2026-10-30T12:00:01.500Z',
    target: { selector: '#submit' }
  },
  {
    id: 'email-5',
    type: 'input',
    timestamp: '2026-10-30T12:00:02.000Z',
    target: { selector: '#email', value: 'alice@example.com' }
  }
];

const coalescedEmailActions = coalesceInputActions(emailDraft);
assert.strictEqual(coalescedEmailActions.filter((action) => action.type === 'input').length, 1);
assert.strictEqual(coalescedEmailActions.find((action) => action.type === 'input').target.value, 'alice@example.com');
assert.strictEqual(buildGeneratedScript(emailDraft, []).filter((step) => step.type === 'input').length, 1);

const uiModel = buildUiStructureModel({
  page: {
    url: 'https://app.example.com/login',
    title: 'Login',
    viewport: { width: 1440, height: 900 },
  },
  regions: [
    { tagName: 'header', id: 'topbar', role: 'navigation' },
    { tagName: 'main', id: 'login-main' },
  ],
  elements: [
    { tagName: 'header', id: 'topbar', role: 'navigation' },
    { tagName: 'main', id: 'login-main', children: [
      { tagName: 'form', id: 'login-form', children: [
        { tagName: 'input', id: 'email', name: 'email', type: 'email', value: 'a@example.com' },
        { tagName: 'button', id: 'submit', text: 'Login' },
      ] }
    ] }
  ]
});
assert.strictEqual(uiModel.page.url, 'https://app.example.com/login');
assert.ok(Array.isArray(uiModel.regions));
assert.ok(Array.isArray(uiModel.components));
assert.ok(Array.isArray(uiModel.controls));
assert.ok(uiModel.controls.some((control) => control.controlType === 'text' || control.controlType === 'email'));
assert.ok(uiModel.components.some((component) => component.semanticName === 'loginForm'));

const repeatedSameField = [
  { id: 'x1', type: 'input', timestamp: '2026-10-30T12:00:00.000Z', target: { selector: '#email', value: 'alice@example.com' } },
  { id: 'x2', type: 'input', timestamp: '2026-10-30T12:00:00.200Z', target: { selector: '#email', value: 'alice@example.com' } },
  { id: 'x3', type: 'input', timestamp: '2026-10-30T12:00:00.400Z', target: { selector: '#email', value: 'alice@example.com' } },
  { id: 'x4', type: 'click', timestamp: '2026-10-30T12:00:00.800Z', target: { selector: '#submit' } }
];

assert.strictEqual(buildGeneratedScript(repeatedSameField, []).filter((step) => step.type === 'input').length, 1);

const multiFieldForm = [
  { id: 'f1', type: 'input', timestamp: '2026-10-30T12:00:03.000Z', target: { selector: '#email', value: 'alice@example.com' } },
  { id: 'f2', type: 'input', timestamp: '2026-10-30T12:00:03.300Z', target: { selector: '#password', value: 'secret123' } },
  { id: 'f3', type: 'click', timestamp: '2026-10-30T12:00:03.800Z', target: { selector: '#submit' } }
];

const scriptSnippet = require('../../src/shared/record-correlation.js').buildScriptSnippet(multiFieldForm, []);
assert.ok(scriptSnippet.includes('page.fill("#email"'));
assert.ok(scriptSnippet.includes('page.fill("#password"'));
assert.ok(scriptSnippet.includes('page.click("#submit"'));
assert.ok(scriptSnippet.includes('登录流程') || scriptSnippet.includes('搜索筛选流程') || scriptSnippet.includes('创建记录流程') || scriptSnippet.includes('页面流程'));

const ultraBundle = buildExportBundle({
  sessionId: 'ultra-001',
  url: 'https://app.example.com/login',
  note: 'ultra',
  createdAt: '2026-10-30T12:00:00.000Z',
  status: 'stopped',
  actions: [{
    id: 'u1',
    type: 'click',
    timestamp: '2026-10-30T12:00:00.000Z',
    url: 'https://app.example.com/login',
    target: { selector: '#submit', text: 'login', value: '' },
    value: ''
  }],
  requests: [{
    id: 'u-r1',
    method: 'POST',
    url: 'https://app.example.com/api/login',
    statusCode: 200,
    classification: 'direct',
    matchedActionId: 'u1',
    confidence: 1,
    startedAt: '2026-10-30T12:00:00.300Z',
    duration: 100,
    responseBody: 'x'.repeat(5000)
  }],
  snapshots: [{
    id: 'snap-1',
    label: 'before',
    timestamp: '2026-10-30T12:00:00.000Z',
    url: 'https://app.example.com/login',
    title: 'Login',
    summary: 'summary text',
    text: 'login form',
    domSummary: [{ tag: 'div', text: 'login form' }],
    structuredDomSummary: {
      root: { tag: 'div' },
      counts: { total: 1 },
      textPreview: 'login form',
      uiStructure: { page: 'login' },
      elements: [{ tag: 'div', text: 'login form' }]
    }
  }],
  traces: [{ id: 't1', summary: 'trace' }],
  apiChains: [{ actionId: 'u1', summary: 'call login' }],
  generatedScript: [{
    step: 1,
    beforeSnapshot: { domSummary: [{ tag: 'div', text: 'very large' }] },
    afterSnapshot: { domSummary: [{ tag: 'div', text: 'very large' }] }
  }],
  script: 'page.click("#submit")',
  playwrightSpec: 'test("login", async ({ page }) => { await page.click("#submit"); });'
}, 'ultra');
assert.strictEqual(ultraBundle.exportMode, 'ultra');
assert.ok(!ultraBundle.jsonContent.includes('generatedScript'));
assert.ok(!ultraBundle.jsonContent.includes('playwrightSpec'));
assert.ok(!ultraBundle.jsonContent.includes('beforeSnapshot'));
assert.ok(!ultraBundle.jsonContent.includes('structuredDomSummary'));
assert.ok(ultraBundle.jsonContent.includes('"actions"'));
assert.ok(ultraBundle.jsonContent.includes('"requests"'));

const hugeSnapshot = {
  id: 'snap-1',
  label: 'before',
  url: 'https://app.example.com/login',
  title: 'Login',
  summary: 'x'.repeat(1500),
  text: 'y'.repeat(1500),
  structuredDomSummary: {
    root: 'body',
    counts: { elements: 20, interactive: 6, regions: 2, components: 3, controls: 6 },
    textPreview: 'z'.repeat(1500),
    elements: Array.from({ length: 20 }, (_, index) => ({
      tag: 'div',
      id: `node-${index}`,
      name: `field-${index}`,
      text: 'a'.repeat(500),
      interactive: index % 2 === 0,
    })),
    uiStructure: {
      page: { title: 'Login' },
      counts: { regions: 2, components: 3, controls: 6 },
      semanticSummary: { primaryRegions: ['header', 'main'] },
      tree: { tag: 'body', children: Array.from({ length: 10 }, () => ({ tag: 'div', children: [{ tag: 'input' }] })) },
    },
  },
};

const compactBundle = buildExportBundle({
  sessionId: 'compact-001',
  actions: [{
    id: 'a-compact',
    type: 'click',
    target: { selector: '#submit' },
    beforeSnapshot: hugeSnapshot,
    afterSnapshot: hugeSnapshot,
  }],
  requests: [{ id: 'r-compact', method: 'POST', url: 'https://app.example.com/api/login', responseBody: 'x'.repeat(2000) }],
  snapshots: [hugeSnapshot],
  script: 'console.log("ok")',
});

const compactData = JSON.parse(compactBundle.jsonContent);
assert.ok(compactData.actions[0].beforeSnapshotSummary);
assert.ok(!Object.prototype.hasOwnProperty.call(compactData.actions[0], 'beforeSnapshot'));
assert.ok(!Object.prototype.hasOwnProperty.call(compactData.actions[0], 'afterSnapshot'));
assert.ok(compactData.snapshots[0].structuredDomSummary.elements.length <= 6);
assert.ok(compactData.snapshots[0].summary.length < hugeSnapshot.summary.length);
assert.ok(compactData.requests[0].responseBody.length < 2000);

const multiSectionSignup = [
  { id: 's1', type: 'input', url: 'https://app.example.com/signup', timestamp: '2026-10-30T12:00:10.000Z', target: { selector: '#email', value: 'user@example.com' }, relatedApiIds: ['api-1'] },
  { id: 's2', type: 'input', url: 'https://app.example.com/signup', timestamp: '2026-10-30T12:00:10.300Z', target: { selector: '#password', value: 'secret123' }, relatedApiIds: ['api-1'] },
  { id: 's3', type: 'click', url: 'https://app.example.com/signup', timestamp: '2026-10-30T12:00:10.800Z', target: { selector: '#continue' }, relatedApiIds: ['api-2'] },
  { id: 's4', type: 'input', url: 'https://app.example.com/signup', timestamp: '2026-10-30T12:00:11.200Z', target: { selector: '#display-name', value: 'Alice' }, relatedApiIds: ['api-2'] },
  { id: 's5', type: 'click', url: 'https://app.example.com/signup', timestamp: '2026-10-30T12:00:11.900Z', target: { selector: '#submit' }, relatedApiIds: ['api-3'] }
];

const signupSnippet = require('../../src/shared/record-correlation.js').buildScriptSnippet(multiSectionSignup, []);
assert.ok(signupSnippet.includes('注册流程') || signupSnippet.includes('登录流程') || signupSnippet.includes('创建记录流程') || signupSnippet.includes('页面流程'));
assert.ok(signupSnippet.includes('api-1') || signupSnippet.includes('api-2') || signupSnippet.includes('api-3'));
assert.ok(signupSnippet.includes('page.fill("#email"'));
assert.ok(signupSnippet.includes('page.fill("#display-name"'));

const multiPageFlow = [
  { id: 'm1', type: 'input', url: 'https://app.example.com/login', timestamp: '2026-10-30T12:00:20.000Z', target: { selector: '#email', value: 'user@example.com' }, relatedApiIds: ['api-login'] },
  { id: 'm2', type: 'click', url: 'https://app.example.com/login', timestamp: '2026-10-30T12:00:20.500Z', target: { selector: '#submit' }, relatedApiIds: ['api-login'] },
  { id: 'm3', type: 'click', url: 'https://app.example.com/dashboard', timestamp: '2026-10-30T12:00:21.500Z', target: { selector: '#view-users' }, relatedApiIds: ['api-users'] },
  { id: 'm4', type: 'input', url: 'https://app.example.com/dashboard', timestamp: '2026-10-30T12:00:21.900Z', target: { selector: '#search', value: 'alice' }, relatedApiIds: ['api-users'] },
  { id: 'm5', type: 'click', url: 'https://app.example.com/dashboard', timestamp: '2026-10-30T12:00:22.300Z', target: { selector: '#apply' }, relatedApiIds: ['api-users'] }
];

const multiPageSnippet = require('../../src/shared/record-correlation.js').buildScriptSnippet(multiPageFlow, []);
assert.ok(multiPageSnippet.includes('登录流程') || multiPageSnippet.includes('搜索筛选流程') || multiPageSnippet.includes('页面流程'));
assert.ok(multiPageSnippet.includes('page.goto("https://app.example.com/login"'));
assert.ok(multiPageSnippet.includes('page.goto("https://app.example.com/dashboard"'));
assert.ok(multiPageSnippet.includes('api-login') || multiPageSnippet.includes('api-users'));

const beforeUi = {
  page: { pageId: 'p1', url: 'https://app.example.com/search', title: 'Search' },
  regions: [{ regionId: 'region-1', label: 'Filters' }, { regionId: 'region-2', label: 'Results' }],
  components: [{ componentId: 'component-1', semanticName: 'searchPanel' }, { componentId: 'component-2', semanticName: 'dataTable' }],
  controls: [{ controlId: 'control-1', label: 'Keyword' }, { controlId: 'control-2', label: 'Search' }],
  tree: { tag: 'div', label: 'page', children: [{ tag: 'form', label: 'search', children: [{ tag: 'input', label: 'Keyword' }] }] }
};

const afterUi = {
  page: { pageId: 'p1', url: 'https://app.example.com/search', title: 'Search' },
  regions: [{ regionId: 'region-1', label: 'Filters' }, { regionId: 'region-3', label: 'Empty State' }],
  components: [{ componentId: 'component-1', semanticName: 'searchPanel' }, { componentId: 'component-3', semanticName: 'dialog' }],
  controls: [{ controlId: 'control-1', label: 'Keyword' }, { controlId: 'control-3', label: 'Apply Filters' }],
  tree: { tag: 'div', label: 'page', children: [{ tag: 'form', label: 'search', children: [{ tag: 'input', label: 'Keyword' }, { tag: 'button', label: 'Apply Filters' }] }] }
};

const diff = buildSnapshotDiffSummary(beforeUi, afterUi);
assert.strictEqual(diff.changedRegions.length, 2);
assert.strictEqual(diff.changedComponents.length, 2);
assert.strictEqual(diff.changedControls.length, 2);
assert.ok(diff.summary.includes('Filters') || diff.summary.includes('searchPanel'));

const mantineStyleNode = {
  tagName: 'button',
  id: 'mantine-dr2ch8g',
  text: 'Submit',
  name: 'submit-button',
  'data-testid': 'submit-button'
};
const stableModel = buildUiStructureModel({
  elements: [
    {
      tagName: 'form',
      id: 'login-form',
      children: [mantineStyleNode]
    }
  ]
});
assert.ok(stableModel.controls.some((control) => control.selector && !String(control.selector).includes('mantine-dr2ch8g')));
assert.ok(stableModel.controls.some((control) => control.selector.includes('submit-button') || control.selector === 'button'));

const ariaLabelNode = {
  tagName: 'button',
  id: 'mantine-random-id',
  'aria-label': 'Search',
  text: 'Search'
};
const ariaLabelSelector = require('../../src/shared/record-correlation.js').buildSelectorFromNode(ariaLabelNode);
assert.ok(String(ariaLabelSelector).includes('aria-label') || String(ariaLabelSelector).includes('Search'));

const combinedSemanticNode = {
  tagName: 'button',
  id: 'mantine-random-id',
  role: 'button',
  'aria-label': 'Add user'
};
const combinedSemanticSelector = require('../../src/shared/record-correlation.js').buildSelectorFromNode(combinedSemanticNode);
assert.ok(String(combinedSemanticSelector).includes('role="button"'));
assert.ok(String(combinedSemanticSelector).includes('aria-label="Add user"'));
assert.ok(!String(combinedSemanticSelector).includes('mantine-random-id'));

console.log('record correlation tests passed');
