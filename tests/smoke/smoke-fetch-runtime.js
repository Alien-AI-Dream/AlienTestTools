const { installFetchInterceptor, matchFiddlerRule } = require('./src/shared/fiddler-runtime.js');

(async () => {
  const logs = [];
  const rules = [{
    id: 'rule-fetch-test',
    name: 'Mock fetch API',
    enabled: true,
    method: 'GET',
    matchType: 'contains',
    urlPattern: '/api/user/info',
    statusCode: 201,
    responseHeaders: { 'Content-Type': 'application/json; charset=utf-8', 'X-Fiddler-Test': 'true' },
    responseBody: JSON.stringify({ ok: true, source: 'fetch-intercept-test' }),
  }];

  const fakeWindow = {
    fetch: async (...args) => {
      return new Response(JSON.stringify({ ok: false, source: 'original' }), { status: 200 });
    },
    XMLHttpRequest: function XMLHttpRequest() {},
    dispatchEvent() {},
  };

  fakeWindow.XMLHttpRequest.prototype = {
    open() {},
    send() {},
    set onreadystatechange(_) {},
    set onload(_) {},
  };

  const runtime = installFetchInterceptor(fakeWindow, {
    getRules: async () => rules,
    onLog: (entry) => logs.push(entry),
  });

  await runtime.refreshRules();
  const matched = matchFiddlerRule(rules, 'https://example.com/api/user/info?x=1', 'GET');
  const result = await fakeWindow.fetch('https://example.com/api/user/info?x=1', { method: 'GET' });
  const text = await result.text();

  console.log('matched rule:', matched && matched.id);
  console.log('status:', result.status);
  console.log('response body:', text);
  console.log('log count:', logs.length);

  if (!matched || result.status !== 201 || !text.includes('fetch-intercept-test') || logs.length === 0) {
    process.exit(1);
  }
})();
