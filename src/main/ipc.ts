// The only messages the app window can send to the main process.
// Every input is checked here, because the window is treated as untrusted.

import { ipcMain } from 'electron';
import { parseProfile, type ProfileKey } from '../profile/profile';
import { SEARCH_ENGINES } from '../plan/engines';
import {
  approveSearchPlan,
  buildSearchPlan,
  type RecipeForPlan,
  type SiteSelection,
} from '../plan/plan';
import { sessionStore } from './session-store';

function parseSelections(input: unknown): SiteSelection[] | undefined {
  if (!Array.isArray(input) || input.length > 1000) return undefined;
  const selections: SiteSelection[] = [];
  for (const item of input) {
    if (typeof item !== 'object' || item === null) return undefined;
    const { siteId, keys } = item as { siteId?: unknown; keys?: unknown };
    if (
      typeof siteId !== 'string' ||
      !Array.isArray(keys) ||
      !keys.every((k) => typeof k === 'string')
    ) {
      return undefined;
    }
    selections.push({ siteId, keys: keys as ProfileKey[] });
  }
  return selections;
}

export function registerIpc(recipes: RecipeForPlan[]): void {
  ipcMain.handle('profile:submit', (_event, input: unknown) => {
    const { profile, errors } = parseProfile(input);
    if (!profile) return { errors };
    const plan = buildSearchPlan(recipes, SEARCH_ENGINES, profile);
    sessionStore.update({ profile, plan, approved: undefined });
    return { errors: [], plan };
  });

  ipcMain.handle('plan:approve', (_event, input: unknown) => {
    const { plan } = sessionStore.get();
    const selections = parseSelections(input);
    if (!plan) return { approved: [], errors: ['Enter your details first.'] };
    if (!selections) return { approved: [], errors: ['Something went wrong. Please try again.'] };
    const result = approveSearchPlan(plan, selections);
    if (result.errors.length === 0) sessionStore.update({ approved: result.approved });
    return result;
  });

  ipcMain.handle('session:clear', () => {
    sessionStore.clear();
    return true;
  });
}
