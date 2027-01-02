// Shape of the API that src/preload/preload.ts exposes to the window.
// Kept in step with the main-process types by hand, because the window can't import them.

interface PlanDetail {
  key: string;
  label: string;
  value: string;
  required: boolean;
}

interface PlanSite {
  id: string;
  name: string;
  website: string;
  kind: 'broker' | 'search-engine';
  canSearch: boolean;
  reason?: string;
  details: PlanDetail[];
}

interface ApprovedSearch {
  siteId: string;
  name: string;
  kind: 'broker' | 'search-engine';
  sends: Record<string, string>;
}

interface Listing {
  id: string;
  siteId: string;
  siteName: string;
  name: string;
  age?: number;
  cities: string[];
  relatives: string[];
  link?: string;
  match: { level: 'likely' | 'possible' | 'unlikely'; reasons: string[] };
}

interface SiteSummary {
  siteId: string;
  name: string;
  outcome: 'found' | 'none' | 'failed' | 'blocked';
  count: number;
}

interface SearchOutcome {
  sites: SiteSummary[];
  engines: { siteId: string; name: string }[];
  listings: Listing[];
}

interface RemovalField {
  key: string;
  label: string;
  shown: string;
  needsApproval: boolean;
  required: boolean;
  warning?: string;
}

interface RemovalPlan {
  listingId: string;
  siteName: string;
  listingName: string;
  listingUrl?: string;
  mode: 'auto' | 'guided';
  fields: RemovalField[];
  steps: string[];
  errors: string[];
  draftNote?: string;
}

type TrackStatus = 'sent' | 'confirmed' | 'removed' | 'still-listed' | 'check-failed';

interface TrackedRequest {
  id: string;
  siteName: string;
  listingUrl?: string;
  listingName: string;
  sentAt: string;
  status: TrackStatus;
  lastChecked?: string;
}

interface SendResult {
  state: 'sent' | 'check-window' | 'needs-you' | 'error';
  message: string;
  request?: TrackedRequest;
}

type AddListingResult =
  | { kind: 'invalid' | 'unknown' }
  | { kind: 'recipe'; listings: Listing[] }
  | {
      kind: 'directory';
      broker: { name: string; domain: string; hasOptOut: boolean; email?: string };
    };

interface OptOutApi {
  versions: { electron: string; chrome: string };
  submitProfile(profile: Record<string, string>): Promise<{ errors: string[]; plan?: PlanSite[] }>;
  approvePlan(
    selections: { siteId: string; keys: string[] }[],
  ): Promise<{ approved: ApprovedSearch[]; errors: string[] }>;
  runSearch(): Promise<SearchOutcome>;
  searchVisible(siteId: string): Promise<{ summary: SiteSummary; listings: Listing[] } | undefined>;
  searchExternal(siteId: string): Promise<boolean>;
  openEngine(siteId: string): Promise<{ opened: number; total: number } | undefined>;
  addListing(link: string): Promise<AddListingResult>;
  openDirectoryOptOut(domain: string): Promise<boolean>;
  openFormExternal(listingId: string): Promise<boolean>;
  copyField(listingId: string, key: string): Promise<boolean>;
  planRemoval(ids: string[]): Promise<RemovalPlan[]>;
  sendRemoval(listingId: string, approvedKeys: string[]): Promise<SendResult>;
  finishRemoval(listingId: string): Promise<TrackedRequest | undefined>;
  openConfirmation(requestId: string, link: string): Promise<{ ok: boolean; message: string }>;
  getTracker(): Promise<{
    on: boolean;
    available: boolean;
    requests: TrackedRequest[];
    due: number;
  }>;
  turnOnTracker(): Promise<{ ok: boolean }>;
  deleteTracker(): Promise<boolean>;
  recheck(): Promise<TrackedRequest[]>;
  clearSession(): Promise<boolean>;
}

interface Window {
  optOut: OptOutApi;
}
