const path = require('path');
const fs = require('fs');

/**
 * Portable strategy: override userData to a 'data' folder
 * next to the executable. This keeps all config local and
 * avoids writing to the Windows registry or %APPDATA%.
 */
function overrideUserData() {
  // 仅 Windows 使用 exe 旁 data 目录；macOS 写入 .app 包内会破坏签名并被 Gatekeeper 拦截，
  // 必须使用系统 userData（~/Library/Application Support/AlienTestTools）
  if (process.platform !== 'win32') return;

  const { app } = require('electron');
  const appPath = app.getAppPath();
  const dataDir = path.join(path.dirname(appPath), 'data');

  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  app.setPath('userData', dataDir);
}

module.exports = { overrideUserData };
