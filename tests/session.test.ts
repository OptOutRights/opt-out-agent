import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openFreshSession } from '../src/automation/session';

describe('openFreshSession', () => {
  it('opens a browser with an empty profile and deletes it on close', async () => {
    const session = await openFreshSession();
    try {
      expect(existsSync(session.profileDir)).toBe(true);

      const page = await session.context.newPage();
      await page.setContent('<h1>hello</h1>');
      await expect(page.textContent('h1')).resolves.toBe('hello');

      // A brand-new profile starts with no cookies.
      await expect(session.context.cookies()).resolves.toEqual([]);
    } finally {
      await session.close();
    }

    expect(existsSync(session.profileDir)).toBe(false);
    // Closing twice is harmless.
    await session.close();
  }, 60_000);
});
