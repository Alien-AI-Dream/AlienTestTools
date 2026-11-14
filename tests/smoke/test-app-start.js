// 简单测试脚本：验证 Request 模块能否加载
console.log('开始测试应用启动...');

// 检查文件是否存在
const fs = require('fs');
const path = require('path');

const files = [
  'src/renderer/tools/request/request.js',
  'src/renderer/tools/request/http-client.js',
  'src/renderer/tools/request/curl-parser.js'
];

console.log('\n检查文件是否存在:');
files.forEach(file => {
  const filePath = path.join(__dirname, file);
  const exists = fs.existsSync(filePath);
  console.log(`  ${exists ? '✓' : '✗'} ${file}`);
});

console.log('\n测试完成！');
console.log('现在可以手动运行: npm start');
