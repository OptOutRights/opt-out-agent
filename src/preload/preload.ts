import { contextBridge } from 'electron';

// The only bridge between the app window and the rest of the app.
// Keep it small: expose specific functions, never Node.js itself.
contextBridge.exposeInMainWorld('optOut', {
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  },
});
