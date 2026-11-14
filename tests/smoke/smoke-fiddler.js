const { findMatchingRule, addRule, getRules } = require('./src/main/fiddler.js');

const rule = addRule({
  name: 'x',
  enabled: true,
  method: 'GET',
  urlPattern: '/api/user/info',
  matchType: 'contains',
  statusCode: 200,
  responseBody: '{"ok":true}',
  responseHeaders: { 'Content-Type': 'application/json; charset=utf-8' },
});

const hit = findMatchingRule({ url: 'https://example.com/api/user/info?a=1', method: 'GET' });
const miss = findMatchingRule({ url: 'https://example.com/api/other', method: 'GET' });

console.log('rules count:', getRules().length);
console.log('hit rule id:', hit && hit.id);
console.log('miss is null:', miss === undefined);
if (!hit || miss) {
  process.exit(1);
}
