// Test how to access Electron APIs
console.log('process.versions.electron:', process.versions.electron);
console.log('process.type:', process.type);
console.log('process.electronBinding:', typeof process.electronBinding);
console.log('process._linkedBinding:', typeof process._linkedBinding);

// Check if electron is in global scope
console.log('global.require:', typeof global.require);

// Try different ways to get electron
console.log('\n--- Trying different require methods ---');
try {
  const electron1 = require('electron');
  console.log('require("electron") type:', typeof electron1);
} catch (err) {
  console.log('require("electron") error:', err.message);
}

// Check module paths
console.log('\n--- Module paths ---');
console.log('require.resolve("electron"):', require.resolve('electron'));
console.log('__dirname:', __dirname);
console.log('__filename:', __filename);
