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
  runSearch: () => ipcRenderer.invoke('search:run'),
  searchVisible: (siteId: unknown) => ipcRenderer.invoke('search:visible', siteId),
  searchExternal: (siteId: unknown) => ipcRenderer.invoke('search:external', siteId),
  openEngine: (siteId: unknown) => ipcRenderer.invoke('engine:open', siteId),
  addListing: (link: unknown) => ipcRenderer.invoke('listing:add', link),
  openDirectoryOptOut: (domain: unknown) => ipcRenderer.invoke('directory:open', domain),
  openFormExternal: (listingId: unknown) => ipcRenderer.invoke('removal:external', listingId),
  copyField: (listingId: unknown, key: unknown) =>
    ipcRenderer.invoke('clipboard:copy', listingId, key),
  planRemoval: (ids: unknown) => ipcRenderer.invoke('removal:plan', ids),
  sendRemoval: (listingId: unknown, approvedKeys: unknown) =>
    ipcRenderer.invoke('removal:send', listingId, approvedKeys),
  finishRemoval: (listingId: unknown) => ipcRenderer.invoke('removal:finished', listingId),
  openConfirmation: (requestId: unknown, link: unknown) =>
    ipcRenderer.invoke('confirm:open', requestId, link),
  getTracker: () => ipcRenderer.invoke('tracker:get'),
  turnOnTracker: () => ipcRenderer.invoke('tracker:turn-on'),
  deleteTracker: () => ipcRenderer.invoke('tracker:delete-all'),
  recheck: () => ipcRenderer.invoke('tracker:recheck'),
  clearSession: () => ipcRenderer.invoke('session:clear'),
});
