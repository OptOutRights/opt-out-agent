import { app, BrowserWindow, session } from 'electron';
import path from 'node:path';

// The app window only ever shows our own local files. Broker sites are opened
// by Playwright in a separate, throwaway browser (see src/automation/session.ts),
// never inside this window.

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1000,
    height: 700,
    title: 'Opt-Out Agent',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  void win.loadFile(path.join(__dirname, '../renderer/index.html'));
}

app.on('web-contents-created', (_event, contents) => {
  // No navigating away from the app's own page, and no pop-up windows.
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

void app.whenReady().then(() => {
  // Refuse every permission request (camera, location, notifications, ...).
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) =>
    callback(false),
  );

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
