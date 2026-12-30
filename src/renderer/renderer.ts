// Runs inside the app window. No Node.js here: only what the preload exposes.
const versionEl = document.getElementById('version');
if (versionEl) {
  const { electron, chrome } = window.optOut.versions;
  versionEl.textContent = `Electron ${electron} · Chromium ${chrome}`;
}
