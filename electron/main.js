const { app, BrowserWindow, shell, dialog, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const { startServer } = require('../server');

let mainWindow = null;
let httpServer = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

// Window color before the page has loaded. Must match --bg in public/index.html.
function startColor(dataDir) {
  let theme = 'system';
  try { theme = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8')).colorMode || theme; } catch { /* first run */ }
  const dark = theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors);
  return dark ? '#1C1F1D' : '#F4F5F2';
}

async function createWindow() {
  const dataDir = path.join(app.getPath('userData'), 'data');
  const started = await startServer({ port: 0, host: '127.0.0.1', dataDir });
  httpServer = started.server;

  mainWindow = new BrowserWindow({
    width: 1160,
    height: 780,
    minWidth: 800,
    minHeight: 600,
    title: 'YFi Control',
    autoHideMenuBar: true,
    backgroundColor: startColor(dataDir),
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  await mainWindow.loadURL(`http://127.0.0.1:${started.port}/`);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow().catch((err) => {
    dialog.showErrorBox('YFi Control Error', err.message || String(err));
    app.quit();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (httpServer) {
    httpServer.close();
    httpServer = null;
  }
});

