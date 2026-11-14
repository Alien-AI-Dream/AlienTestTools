console.log('=== Debug script start ===');
console.log('1. Loading electron...');
const electron = require('electron');
console.log('2. electron object:', typeof electron);
console.log('3. electron.app:', typeof electron.app);
console.log('4. electron keys:', Object.keys(electron).slice(0, 10));

if (electron.app) {
  console.log('5. Electron app is available');
  const { app, BrowserWindow } = electron;
  console.log('6. app:', typeof app);
  console.log('7. BrowserWindow:', typeof BrowserWindow);
} else {
  console.log('5. ERROR: electron.app is undefined!');
  console.log('   This means electron is not running in the correct context');
}
