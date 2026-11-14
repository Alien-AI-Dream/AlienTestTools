console.log('=== Process Info ===');
console.log('process.type:', process.type);
console.log('process.versions.electron:', process.versions.electron);
console.log('process.versions.node:', process.versions.node);
console.log('process.versions.chrome:', process.versions.chrome);

console.log('\n=== Module Resolution ===');
console.log('__dirname:', __dirname);
console.log('__filename:', __filename);

console.log('\n=== require.resolve ===');
try {
  const electronPath = require.resolve('electron');
  console.log('electron resolved to:', electronPath);
} catch (e) {
  console.log('electron resolve error:', e.message);
}

console.log('\n=== Actual require ===');
const electron = require('electron');
console.log('typeof electron:', typeof electron);
console.log('electron value:', electron);

if (typeof electron === 'object') {
  console.log('electron keys:', Object.keys(electron));
  console.log('electron.app:', electron.app);
}

process.exit(0);
