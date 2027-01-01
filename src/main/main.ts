import { app, BrowserWindow, session } from 'electron';
import path from 'node:path';
import { loadRecipes } from '../recipes/load';
import { registerIpc } from './ipc';

// An in-memory partition: the window's storage (cookies, cache, local storage)
// is never written to disk.
const WINDOW_PARTITION = 'opt-out-agent';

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
      partition: WINDOW_PARTITION,
      spellcheck: false,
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
  for (const s of [session.defaultSession, session.fromPartition(WINDOW_PARTITION)]) {
    s.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  }

  const { recipes, skipped } = loadRecipes(path.join(app.getAppPath(), 'recipes'));
  if (skipped.length > 0) console.warn(`Skipped invalid recipes: ${skipped.join(', ')}`);
  registerIpc(recipes);

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
