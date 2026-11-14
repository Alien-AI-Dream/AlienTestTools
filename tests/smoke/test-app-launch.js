const { app, BrowserWindow } = require('electron');

console.log('Electron main process started');
console.log('app.isReady():', app.isReady());

app.whenReady().then(() => {
  console.log('App is ready!');
  console.log('Creating window...');

  const win = new BrowserWindow({
    width: 400,
    height: 300,
    show: false,
  });

  win.loadURL('data:text/html,<h1>Test OK</h1>');

  win.once('ready-to-show', () => {
    console.log('Window ready');
    win.show();

    setTimeout(() => {
      console.log('Closing...');
      app.quit();
    }, 2000);
  });
});

app.on('window-all-closed', () => {
  app.quit();
});
