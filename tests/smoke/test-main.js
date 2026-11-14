// Minimal test to isolate the issue
console.log('Step 1: Script started');

console.log('Step 2: About to require electron');
const electron = require('electron');
console.log('Step 3: electron type:', typeof electron);
console.log('        electron value:', electron);

console.log('Step 4: Trying to destructure...');
try {
  const { app, BrowserWindow } = electron;
  console.log('Step 5: app type:', typeof app);
  console.log('        BrowserWindow type:', typeof BrowserWindow);
} catch (e) {
  console.error('Step 5 ERROR:', e.message);
}

console.log('Step 6: Test complete');
