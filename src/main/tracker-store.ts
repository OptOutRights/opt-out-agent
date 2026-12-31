// Saves tracked requests only if the user turns tracking on. The file is
// encrypted with the operating system's keychain (Electron safeStorage) and
// can be deleted at any time.

import { app, safeStorage } from 'electron';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { TrackedRequest } from '../tracker/tracker';

const file = (): string => path.join(app.getPath('userData'), 'tracked-requests.enc');

export const trackerStore = {
  available: (): boolean => safeStorage.isEncryptionAvailable(),
  isOn: (): boolean => existsSync(file()),
  load(): TrackedRequest[] {
    if (!existsSync(file())) return [];
    try {
      return JSON.parse(safeStorage.decryptString(readFileSync(file()))) as TrackedRequest[];
    } catch {
      return [];
    }
  },
  save(requests: TrackedRequest[]): boolean {
    if (!safeStorage.isEncryptionAvailable()) return false;
    writeFileSync(file(), safeStorage.encryptString(JSON.stringify(requests)), { mode: 0o600 });
    return true;
  },
  deleteAll(): void {
    rmSync(file(), { force: true });
  },
};
