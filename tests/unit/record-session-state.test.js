const assert = require('assert');
const { shouldAcceptRecordPayload, mergeRecordPayload, dedupeRecordEntries, coalesceInputActions } = require('../../src/shared/record-correlation.js');

const currentSession = {
  actions: [{ id: 'a1', type: 'click' }],
  requests: [{ id: 'r1', method: 'POST' }],
  snapshots: [{ id: 's1', summary: 'before' }],
};

assert.strictEqual(
  shouldAcceptRecordPayload(currentSession, { actions: [], requests: [], snapshots: [] }),
  false,
  'empty stale payload should not clear active session data'
);

assert.strictEqual(
  shouldAcceptRecordPayload(currentSession, { actions: [{ id: 'a2' }], requests: [], snapshots: [] }),
  true,
  'new non-empty payload should replace the session data'
);

assert.strictEqual(
  shouldAcceptRecordPayload(currentSession, null),
  false,
  'null payload should be ignored while session still has data'
);

assert.strictEqual(
  shouldAcceptRecordPayload({ actions: [], requests: [], snapshots: [] }, { actions: [], requests: [], snapshots: [] }),
  true,
  'fresh empty session can remain empty'
);

assert.strictEqual(
  shouldAcceptRecordPayload({ actions: [], requests: [], snapshots: [] }, { actions: [{ id: 'a2' }], requests: [], snapshots: [] }),
  true,
  'new session with real content is accepted'
);

const merged = mergeRecordPayload(currentSession, {
  actions: [{ id: 'a2', type: 'click' }, { id: 'a1', type: 'click' }],
  requests: [{ id: 'r2', method: 'GET' }],
  snapshots: [{ id: 's1', summary: 'before' }, { id: 's2', summary: 'after redirect' }],
});

assert.strictEqual(merged.actions.length, 2, 'previous and new actions should both remain');
assert.strictEqual(merged.requests.length, 2, 'requests should be merged without duplicates');
assert.strictEqual(merged.snapshots.length, 2, 'snapshots should persist across redirect');
assert.strictEqual(dedupeRecordEntries([{ id: 'x' }, { id: 'x' }, { id: 'y' }]).length, 2, 'dedupe helper preserves unique entries');

const coalesced = coalesceInputActions([
  { id: 'i1', type: 'input', timestamp: '2026-10-30T12:00:00.000Z', target: { selector: '#email', value: 'a' } },
  { id: 'i2', type: 'input', timestamp: '2026-10-30T12:00:00.150Z', target: { selector: '#email', value: 'ab' } },
  { id: 'i3', type: 'input', timestamp: '2026-10-30T12:00:00.300Z', target: { selector: '#email', value: 'abc' } },
  { id: 'i4', type: 'click', timestamp: '2026-10-30T12:00:00.500Z', target: { selector: '#submit' } },
]);

assert.strictEqual(coalesced.length, 2, 'repeated keypresses should collapse to the final input action');
assert.strictEqual(coalesced[0].target.value, 'abc', 'the final input value should be retained');

console.log('record session state tests passed');
