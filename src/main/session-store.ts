// Holds this session's personal data in memory only. Nothing here is written
// to disk; clear() forgets it, and quitting the app forgets it too.

import type { Profile } from '../profile/profile';
import type { ApprovedSearch, PlanSite } from '../plan/plan';
import type { MatchResult } from '../match/match';
import type { RemovalPlan } from '../removal/removal-plan';
import type { FoundListing } from '../search/results';
import type { TrackedRequest } from '../tracker/tracker';

export interface SessionState {
  profile?: Profile;
  plan?: PlanSite[];
  approved?: ApprovedSearch[];
  listings?: (FoundListing & { match: MatchResult })[];
  removalPlans?: Record<string, RemovalPlan>;
  /** How many groups of broker sites each search engine has opened so far. */
  engineRounds?: Record<string, number>;
  /** Requests sent this session. Saved to disk only if tracking is on. */
  requests?: TrackedRequest[];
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
