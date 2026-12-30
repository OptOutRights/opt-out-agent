import { chromium, type BrowserContext } from 'playwright';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

export interface FreshSession {
  /** The automated browser. Every page opened here uses the throwaway profile. */
  context: BrowserContext;
  /** Temporary folder holding cookies, cache and history for this session only. */
  profileDir: string;
  /** Closes the browser and deletes the profile folder. Safe to call more than once. */
  close(): Promise<void>;
}

export interface FreshSessionOptions {
  /** Show the browser window. Needed when the user must solve a CAPTCHA. */
  headless?: boolean;
}

/**
 * Opens an automated browser with a brand-new, empty profile.
 * Nothing from the user's everyday browser is shared, and the profile is
 * deleted when the session closes, so broker visits leave no trace on disk.
 */
export async function openFreshSession(options: FreshSessionOptions = {}): Promise<FreshSession> {
  const profileDir = await mkdtemp(path.join(tmpdir(), 'opt-out-agent-'));

  let context: BrowserContext;
  try {
    context = await chromium.launchPersistentContext(profileDir, {
      headless: options.headless ?? true,
      acceptDownloads: false,
    });
  } catch (error) {
    await rm(profileDir, { recursive: true, force: true });
    throw error;
  }

  let closed = false;
  return {
    context,
    profileDir,
    async close() {
      if (closed) return;
      closed = true;
      try {
        await context.close();
      } finally {
        await rm(profileDir, { recursive: true, force: true });
      }
    },
  };
}
