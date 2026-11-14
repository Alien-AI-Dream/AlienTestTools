// 测试响应头显示的小工具
// 可以在控制台运行这个来测试

async function testRequest() {
  const result = await window.alienAPI.sendRequest({
    url: 'https://httpbin.org/get',
    method: 'GET',
    headers: {
      'User-Agent': 'AlienTestTools/1.0'
    }
  });

  console.log('=== 测试结果 ===');
  console.log('Success:', result.success);
  console.log('Status:', result.status);
  console.log('Headers:', result.headers);
  console.log('Headers Type:', typeof result.headers);
  console.log('Headers Keys:', result.headers ? Object.keys(result.headers) : 'undefined');
  console.log('Data:', result.data);

  return result;
}

// 运行测试
testRequest();
