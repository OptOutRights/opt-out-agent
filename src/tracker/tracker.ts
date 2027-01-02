// Keeps track of removal requests. Kept only if the user opts in; then it is
// stored encrypted on this computer (see src/main/tracker-store.ts).

export type TrackStatus = 'sent' | 'confirmed' | 'removed' | 'still-listed' | 'check-failed';

export interface TrackedRequest {
  id: string;
  siteId: string;
  siteName: string;
  listingUrl?: string;
  /** Text to look for on the listing page, usually the displayed name. */
  listingName: string;
  sentAt: string;
  status: TrackStatus;
  lastChecked?: string;
}

export const STATUS_TEXT: Record<TrackStatus, string> = {
  sent: 'Request sent',
  confirmed: 'Confirmation link opened',
  removed: 'Removed',
  'still-listed': 'Still listed',
  'check-failed': "Couldn't check",
};

export interface PageCheck {
  /** HTTP status of the listing page, or 0 if it didn't load. */
  status: number;
  finalUrl: string;
  /** Whether the listing's name still appears on the page. */
  nameShown: boolean;
}

/**
 * Decides whether a listing is gone after reopening its link. A missing page
 * (404/410), a redirect away from the listing, or a page that no longer shows
 * the name all count as removed.
 */
export function judgeRecheck(listingUrl: string, check: PageCheck): TrackStatus {
  if (check.status === 0 || check.status >= 500 || check.status === 403 || check.status === 429) {
    return 'check-failed';
  }
  if (check.status === 404 || check.status === 410) return 'removed';
  const samePage = (() => {
    try {
      const a = new URL(listingUrl);
      const b = new URL(check.finalUrl);
      return (
        a.hostname === b.hostname && a.pathname.replace(/\/$/, '') === b.pathname.replace(/\/$/, '')
      );
    } catch {
      return false;
    }
  })();
  if (!samePage) return 'removed';
  return check.nameShown ? 'still-listed' : 'removed';
}

/** Days to wait before the first re-check, after a request is sent. */
export const FIRST_RECHECK_DAYS = 3;

export function isDue(request: TrackedRequest, now: Date, days = FIRST_RECHECK_DAYS): boolean {
  if (request.status === 'removed' || !request.listingUrl) return false;
  const since = new Date(request.lastChecked ?? request.sentAt).getTime();
  return now.getTime() - since >= days * 24 * 60 * 60 * 1000;
}
