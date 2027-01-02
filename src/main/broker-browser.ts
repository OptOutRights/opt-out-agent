// Opens broker pages in app windows that use a fresh, memory-only browser
// profile. Nothing (cookies, cache, history) is written to disk, and wipe()
// forgets everything. These windows are ordinary browser windows: the app
// doesn't hide that it is an app, and the user solves any check themselves.

import { BrowserWindow, session } from 'electron';
import { randomUUID } from 'node:crypto';

export type UrlCheck = (url: string) => boolean;

export interface LoadResult {
  status: number;
  finalUrl: string;
}

const LOAD_TIMEOUT_MS = 30_000;

export class BrokerBrowser {
  // No "persist:" prefix, so Electron keeps this profile in memory only.
  private partition = `broker-${randomUUID()}`;
  private windows = new Set<BrowserWindow>();

  private makeWindow(show: boolean, isAllowed: UrlCheck, parent?: BrowserWindow): BrowserWindow {
    const ses = session.fromPartition(this.partition);
    ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    ses.setPermissionCheckHandler(() => false);
    ses.on('will-download', (event) => event.preventDefault());

    const win = new BrowserWindow({
      width: 1000,
      height: 800,
      show,
      parent,
      title: 'Opt-Out Agent: broker page',
      webPreferences: {
        partition: this.partition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    });
    // Stay on the broker's own pages; no pop-ups.
    const guard = (event: { preventDefault(): void }, url: string): void => {
      if (!isAllowed(url)) event.preventDefault();
    };
    win.webContents.on('will-navigate', guard);
    win.webContents.on('will-redirect', guard);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    // Don't let broker pages reach devices on the local network or learn local
    // IP addresses through WebRTC (this also avoids macOS's local network prompt).
    win.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
    this.windows.add(win);
    win.on('closed', () => this.windows.delete(win));
    return win;
  }

  async load(win: BrowserWindow, url: string): Promise<LoadResult> {
    let status = 0;
    let finalUrl = url;
    const onNavigate = (_e: unknown, navUrl: string, code: number): void => {
      status = code;
      finalUrl = navUrl;
    };
    win.webContents.on('did-navigate', onNavigate);
    try {
      await Promise.race([
        win.loadURL(url),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS)),
      ]);
    } catch {
      // A failed or blocked load leaves status at 0 unless a page arrived.
    } finally {
      win.webContents.off('did-navigate', onNavigate);
    }
    return { status, finalUrl };
  }

  /** Loads a page in a hidden window, runs a read-only script, and closes the window. */
  async read<T>(
    url: string,
    script: string,
    isAllowed: UrlCheck,
  ): Promise<LoadResult & { data?: T }> {
    const win = this.makeWindow(false, isAllowed);
    try {
      const loaded = await this.load(win, url);
      if (loaded.status === 0) return loaded;
      const data = (await win.webContents.executeJavaScript(script)) as T;
      return { ...loaded, data };
    } catch {
      return { status: 0, finalUrl: url };
    } finally {
      if (!win.isDestroyed()) win.destroy();
    }
  }

  /** Opens a page in a visible window the user can see and use. */
  async open(
    url: string,
    isAllowed: UrlCheck,
    parent?: BrowserWindow,
  ): Promise<{ win: BrowserWindow } & LoadResult> {
    const win = this.makeWindow(true, isAllowed, parent);
    const loaded = await this.load(win, url);
    return { win, ...loaded };
  }

  async run<T>(win: BrowserWindow, script: string): Promise<T | undefined> {
    if (win.isDestroyed()) return undefined;
    try {
      return (await win.webContents.executeJavaScript(script)) as T;
    } catch {
      return undefined;
    }
  }

  /** Waits until a selector exists on the page, up to the given time. */
  async waitFor(
    win: BrowserWindow,
    selector: string,
    ms = 15_000,
    enabled = false,
  ): Promise<boolean> {
    const end = Date.now() + ms;
    const sel = JSON.stringify(selector);
    const check = enabled
      ? `(() => { const el = document.querySelector(${sel}); return !!el && !el.disabled; })()`
      : `!!document.querySelector(${sel})`;
    while (Date.now() < end) {
      const found = await this.run<boolean>(win, check);
      if (found) return true;
      await new Promise((r) => setTimeout(r, 500));
    }
    return false;
  }

  /** Closes every broker window and forgets the browser profile. */
  async wipe(): Promise<void> {
    for (const win of this.windows) if (!win.isDestroyed()) win.destroy();
    this.windows.clear();
    const ses = session.fromPartition(this.partition);
    await ses.clearStorageData();
    await ses.clearCache();
    this.partition = `broker-${randomUUID()}`;
  }
}
