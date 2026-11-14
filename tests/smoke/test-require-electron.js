// Test require('electron') from main process
console.log('=== Electron require test ===');
console.log('1. process.type:', process.type);
console.log('2. process.versions.electron:', process.versions.electron);

console.log('\n3. Attempting require("electron")...');
try {
  const electron = require('electron');
  console.log('4. Type of electron:', typeof electron);

  if (typeof electron === 'string') {
    console.log('5. ERROR: electron is a string (path):', electron);
    console.log('   This means we are NOT in Electron runtime!');
  } else {
    console.log('5. electron.app exists:', typeof electron.app);
    console.log('   electron.BrowserWindow exists:', typeof electron.BrowserWindow);
  }
} catch (err) {
  console.error('4. ERROR:', err.message);
}

console.log('\n=== Test complete ===');
