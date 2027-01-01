// Shape of the API that src/preload/preload.ts exposes to the window.
// Kept in step with src/plan/plan.ts by hand, because the window can't import it.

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

interface OptOutApi {
  versions: { electron: string; chrome: string };
  submitProfile(profile: Record<string, string>): Promise<{ errors: string[]; plan?: PlanSite[] }>;
  approvePlan(
    selections: { siteId: string; keys: string[] }[],
  ): Promise<{ approved: ApprovedSearch[]; errors: string[] }>;
  clearSession(): Promise<boolean>;
}

interface Window {
  optOut: OptOutApi;
}
