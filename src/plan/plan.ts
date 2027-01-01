// Builds the search plan: one row per site, showing exactly what would be sent.
// Nothing here contacts any site. Searches run only after the user approves.

import { PROFILE_LABELS, profileValue, type Profile, type ProfileKey } from '../profile/profile';
import type { SearchEngine } from './engines';

/** The parts of a recipe the search plan needs. */
export interface RecipeForPlan {
  id: string;
  name: string;
  website: string;
  search: { method: 'url-template' | 'form' | 'none' | 'manual'; sends?: ProfileKey[] };
}

export interface PlanDetail {
  key: ProfileKey;
  label: string;
  value: string;
  /** Required details can't be unticked on their own; untick the whole site instead. */
  required: boolean;
}

export interface PlanSite {
  id: string;
  name: string;
  website: string;
  kind: 'broker' | 'search-engine';
  /** False when the app can't search this site; `reason` says why. */
  canSearch: boolean;
  reason?: string;
  details: PlanDetail[];
}

export interface SiteSelection {
  siteId: string;
  keys: ProfileKey[];
}

export interface ApprovedSearch {
  siteId: string;
  name: string;
  kind: PlanSite['kind'];
  sends: Partial<Record<ProfileKey, string>>;
}

function detail(profile: Profile, key: ProfileKey, required: boolean): PlanDetail | undefined {
  const value = profileValue(profile, key);
  return value === undefined ? undefined : { key, label: PROFILE_LABELS[key], value, required };
}

function brokerRow(recipe: RecipeForPlan, profile: Profile): PlanSite {
  const base = {
    id: recipe.id,
    name: recipe.name,
    website: recipe.website,
    kind: 'broker' as const,
  };
  const { method, sends = [] } = recipe.search;

  if (method === 'none') {
    return {
      ...base,
      canSearch: false,
      details: [],
      reason:
        "This site's search is paid, so the app doesn't search it. You can still ask it to remove your information later.",
    };
  }
  if (method === 'manual') {
    return {
      ...base,
      canSearch: false,
      details: [],
      reason:
        'This site blocks automated searches. You can search it yourself later, and the app will guide you.',
    };
  }

  const missing = sends.filter((key) => profileValue(profile, key) === undefined);
  if (missing.length > 0) {
    const names = missing.map((key) => PROFILE_LABELS[key].toLowerCase()).join(' and ');
    return {
      ...base,
      canSearch: false,
      details: [],
      reason: `Searching this site needs your ${names}, which you didn't enter.`,
    };
  }
  return { ...base, canSearch: true, details: sends.map((key) => detail(profile, key, true)!) };
}

function engineRow(engine: SearchEngine, profile: Profile): PlanSite {
  const details = [
    ...engine.sends.map((key) => detail(profile, key, true)),
    ...engine.optional.map((key) => detail(profile, key, false)),
  ].filter((d): d is PlanDetail => d !== undefined);
  return {
    id: engine.id,
    name: engine.name,
    website: engine.website,
    kind: 'search-engine',
    canSearch: true,
    details,
  };
}

/** One row per broker recipe and per search engine, with the details each would receive. */
export function buildSearchPlan(
  recipes: RecipeForPlan[],
  engines: SearchEngine[],
  profile: Profile,
): PlanSite[] {
  const brokers = recipes.map((recipe) => brokerRow(recipe, profile));
  // Sites the app can search come first, then the ones it can't.
  brokers.sort((a, b) => Number(b.canSearch) - Number(a.canSearch) || a.name.localeCompare(b.name));
  return [...brokers, ...engines.map((engine) => engineRow(engine, profile))];
}

/**
 * Turns the user's ticks into the list of searches to run. Only sites the app
 * can search, and only ticked details, are included. A site whose required
 * detail was unticked is rejected rather than searched with less.
 */
export function approveSearchPlan(
  plan: PlanSite[],
  selections: SiteSelection[],
): { approved: ApprovedSearch[]; errors: string[] } {
  const approved: ApprovedSearch[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  for (const selection of selections) {
    const site = plan.find((s) => s.id === selection.siteId);
    if (!site || !site.canSearch || seen.has(site.id)) {
      errors.push(`"${selection.siteId}" can't be searched.`);
      continue;
    }
    seen.add(site.id);

    const ticked = new Set(selection.keys);
    const missingRequired = site.details.filter((d) => d.required && !ticked.has(d.key));
    if (missingRequired.length > 0) {
      errors.push(
        `${site.name} needs ${missingRequired.map((d) => d.label.toLowerCase()).join(' and ')} to search.`,
      );
      continue;
    }

    const sends: ApprovedSearch['sends'] = {};
    for (const d of site.details) if (ticked.has(d.key)) sends[d.key] = d.value;
    approved.push({ siteId: site.id, name: site.name, kind: site.kind, sends });
  }
  return { approved, errors };
}
