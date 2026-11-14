const { app, BrowserWindow } = require('electron');

console.log('Electron loaded successfully!');
console.log('app type:', typeof app);
console.log('BrowserWindow type:', typeof BrowserWindow);

app.whenReady().then(() => {
  console.log('App is ready!');
  const win = new BrowserWindow({ width: 400, height: 300 });
  win.loadURL('data:text/html,<h1>Test Window</h1>');

  setTimeout(() => {
    console.log('Closing...');
    app.quit();
  }, 2000);
});

app.on('window-all-closed', () => {
  app.quit();
});
