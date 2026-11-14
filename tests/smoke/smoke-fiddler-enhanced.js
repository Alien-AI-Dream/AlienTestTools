const fs = require('fs');
const path = require('path');
const {
  addRule,
  getRules,
  saveRulesToDisk,
  loadRulesFromDisk,
  importRulesFromPayload,
  exportRulesToJson,
  getRecordingState,
  setRecordingEnabled,
  findMatchingRule,
} = require('./src/main/fiddler.js');

const storagePath = path.join(process.cwd(), 'fiddler-rules.json');

if (fs.existsSync(storagePath)) {
  fs.unlinkSync(storagePath);
}

const createdRule = addRule({
  name: 'Enhanced save import test',
  enabled: true,
  method: 'GET',
  urlPattern: '/api/user/info',
  matchType: 'contains',
  statusCode: 201,
  responseBody: '{"status":"ok"}',
  responseHeaders: { 'Content-Type': 'application/json; charset=utf-8' },
});

const saved = saveRulesToDisk();
const loaded = loadRulesFromDisk();
const exported = exportRulesToJson();
const imported = importRulesFromPayload([
  {
    id: 'imported-rule',
    name: 'Imported Rule',
    enabled: true,
    method: 'POST',
    urlPattern: '/api/login',
    matchType: 'contains',
    statusCode: 200,
    responseBody: '{"ok":true}',
    responseHeaders: { 'Content-Type': 'application/json; charset=utf-8' },
  },
]);
const stateBefore = getRecordingState();
const stateAfter = setRecordingEnabled(false);
const matched = findMatchingRule({ url: 'https://example.com/api/login?source=import', method: 'POST' });

console.log('created rule:', !!createdRule);
console.log('saved ok:', saved.success);
console.log('loaded count:', loaded.length);
console.log('export contains url:', exported.data.includes('/api/user/info'));
console.log('imported count:', imported.length);
console.log('recording enabled before:', stateBefore.enabled);
console.log('recording enabled after:', stateAfter.enabled);
console.log('match is imported rule:', matched && matched.id === 'imported-rule');

if (!createdRule || !saved.success || loaded.length < 1 || !exported.data.includes('/api/user/info') || imported.length !== 1 || !stateBefore.enabled || stateAfter.enabled !== false || !matched || matched.id !== 'imported-rule') {
  process.exit(1);
}

if (fs.existsSync(storagePath)) {
  fs.unlinkSync(storagePath);
}
