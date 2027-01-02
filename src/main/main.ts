import { app, BrowserWindow, session } from 'electron';
import path from 'node:path';
import { loadRecipes } from '../recipes/load';
import { loadDirectory } from '../directory/directory';
import type { BrokerBrowser } from './broker-browser';
import { registerIpc } from './ipc';

// An in-memory partition: the window's storage (cookies, cache, local storage)
// is never written to disk.
const WINDOW_PARTITION = 'opt-out-agent';

// Developers and tests can keep app data in a separate folder.
if (!app.isPackaged && process.env.OPT_OUT_AGENT_USER_DATA) {
  app.setPath('userData', process.env.OPT_OUT_AGENT_USER_DATA);
}

// The app window only ever shows our own local files. Broker pages open in
// separate windows with their own memory-only profile (see broker-browser.ts).
let mainWindow: BrowserWindow | undefined;
let broker: BrokerBrowser | undefined;

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1000,
    height: 760,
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
  // No navigating away from the app's own page.
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = undefined;
  });
  mainWindow = win;
  void win.loadFile(path.join(__dirname, '../renderer/index.html'));
}

app.on('web-contents-created', (_event, contents) => {
  // No pop-up windows anywhere.
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

void app.whenReady().then(() => {
  // Refuse every permission request (camera, location, notifications, ...).
  for (const s of [session.defaultSession, session.fromPartition(WINDOW_PARTITION)]) {
    s.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  }

  // Developers can point the app at another recipe folder, for example a local test form.
  const recipesDir =
    !app.isPackaged && process.env.OPT_OUT_AGENT_RECIPES
      ? process.env.OPT_OUT_AGENT_RECIPES
      : path.join(app.getAppPath(), 'recipes');
  const { recipes, skipped } = loadRecipes(recipesDir);
  if (skipped.length > 0) console.warn(`Skipped invalid recipes: ${skipped.join(', ')}`);
  // Development only: tests can make saved requests due for a re-check at once.
  const recheckDays =
    !app.isPackaged && process.env.OPT_OUT_AGENT_RECHECK_DAYS
      ? Number(process.env.OPT_OUT_AGENT_RECHECK_DAYS)
      : undefined;
  broker = registerIpc(recipes, loadDirectory(recipesDir), () => mainWindow, { recheckDays });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// End-of-session wipe: forget the broker browser profile when the app closes.
let wiped = false;
app.on('before-quit', (event) => {
  if (wiped || !broker) return;
  event.preventDefault();
  void broker.wipe().finally(() => {
    wiped = true;
    app.quit();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
