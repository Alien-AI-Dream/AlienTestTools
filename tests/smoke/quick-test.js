// 快速测试：启动应用 5 秒后自动关闭
const { app, BrowserWindow } = require('electron');
const path = require('path');

let win;

app.whenReady().then(() => {
  console.log('[test] App ready, creating window...');

  win = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: {
      preload: path.join(__dirname, 'src', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.loadFile(path.join(__dirname, 'src', 'renderer', 'index.html'));
  win.webContents.openDevTools();

  // 监听控制台消息
  win.webContents.on('console-message', (event, level, message) => {
    console.log(`[renderer] ${message}`);
  });

  // 5 秒后关闭
  setTimeout(() => {
    console.log('[test] Closing app...');
    app.quit();
  }, 5000);
});

app.on('window-all-closed', () => {
  app.quit();
});
