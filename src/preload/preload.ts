import { contextBridge, ipcRenderer } from 'electron';

// The only bridge between the app window and the rest of the app.
// Keep it small: expose specific functions, never Node.js or ipcRenderer itself.
contextBridge.exposeInMainWorld('optOut', {
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  },
  submitProfile: (profile: unknown) => ipcRenderer.invoke('profile:submit', profile),
  approvePlan: (selections: unknown) => ipcRenderer.invoke('plan:approve', selections),
  clearSession: () => ipcRenderer.invoke('session:clear'),
});
