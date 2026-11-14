const assert = require('assert');
const { buildActionTrace, buildApiChains, buildGeneratedScript, buildPlaywrightSpec, buildExportBundle } = require('../../src/shared/record-correlation.js');

const actions = [
  {
    id: 'a1',
    type: 'click',
    timestamp: '2026-10-30T12:00:00.000Z',
    url: 'https://app.example.com/dashboard',
    beforeSnapshot: { summary: 'dashboard before' },
    afterSnapshot: { summary: 'dashboard after' },
    target: { selector: '#login-btn' }
  },
  {
    id: 'a2',
    type: 'input',
    timestamp: '2026-10-30T12:00:04.000Z',
    url: 'https://app.example.com/search',
    beforeSnapshot: { summary: 'search before' },
    afterSnapshot: { summary: 'search after' }
  }
];

const requests = [
  {
    id: 'r1',
    method: 'POST',
    url: 'https://app.example.com/api/login',
    startedAt: '2026-10-30T12:00:00.300Z',
    actionId: 'a1'
  },
  {
    id: 'r2',
    method: 'GET',
    url: 'https://app.example.com/api/search?q=abc',
    startedAt: '2026-10-30T12:00:05.500Z',
    actionId: 'a2'
  }
];

const trace = buildActionTrace(actions, requests);
assert.strictEqual(trace.length, 2);
assert.strictEqual(trace[0].relatedRequests.length, 1);
assert.strictEqual(trace[0].relatedRequests[0].id, 'r1');
assert.strictEqual(trace[0].beforeSnapshot.summary, 'dashboard before');

const chains = buildApiChains(actions, requests);
assert.strictEqual(chains[0].actionId, 'a1');
assert.strictEqual(chains[1].actionId, 'a2');

const script = buildGeneratedScript(actions, requests);
assert.strictEqual(script[0].type, 'click');
assert.strictEqual(script[0].selector, '#login-btn');
assert.strictEqual(script[0].relatedApiIds.includes('r1'), true);
assert.strictEqual(script[1].type, 'input');

const spec = buildPlaywrightSpec(actions, requests);
assert.strictEqual(spec.includes('test('), true);
assert.strictEqual(spec.includes('page.click'), true);
assert.strictEqual(spec.includes('linked APIs'), true);

const bundle = buildExportBundle({
  sessionId: 'trace-123',
  actions,
  requests,
  snapshots: [],
  script: 'await page.click("#login-btn");',
  playwrightSpec: spec,
});
assert.strictEqual(bundle.jsonFileName.endsWith('.json'), true);
assert.strictEqual(bundle.specFileName.endsWith('.spec.js'), true);
assert.strictEqual(bundle.jsonContent.includes('"sessionId": "trace-123"'), true);
assert.strictEqual(bundle.specContent.includes('test('), true);

console.log('record trace tests passed');
