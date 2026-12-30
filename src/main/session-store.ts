// Holds this session's personal data in memory only. Nothing here is written
// to disk; clear() forgets it, and quitting the app forgets it too.

import type { Profile } from '../profile/profile';
import type { ApprovedSearch, PlanSite } from '../plan/plan';

interface SessionState {
  profile?: Profile;
  plan?: PlanSite[];
  approved?: ApprovedSearch[];
}

let state: SessionState = {};

export const sessionStore = {
  get: (): Readonly<SessionState> => state,
  update(changes: SessionState): void {
    state = { ...state, ...changes };
  },
  clear(): void {
    state = {};
  },
};
