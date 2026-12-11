const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { startApiServer } = require('./api-server.cjs');

let mainWindow = null;
let apiServerInstance = null;

async function createWindow() {
  const { server, port } = await startApiServer(4570, '0.0.0.0');
  apiServerInstance = server;

  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1180,
    minHeight: 720,
    title: 'FaktuFlow — System Sprzedaży, Magazynu, KSeF i AI',
    backgroundColor: '#020617',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
  const isDev = process.env.FAKTUFLOW_DEV === '1' || (!fs.existsSync(distIndex));

  if (isDev) {
    await mainWindow.loadURL('http://127.0.0.1:5173');
  } else {
    await mainWindow.loadFile(distIndex);
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (apiServerInstance) {
    try {
      apiServerInstance.close();
    } catch (_) {}
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
