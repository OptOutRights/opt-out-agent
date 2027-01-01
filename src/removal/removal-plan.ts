// Works out what an opt-out form would receive, and flags anything the
// broker's listing doesn't already show, so the user can decide before sending.

import { PROFILE_LABELS, US_STATES, profileValue, type Profile } from '../profile/profile';
import type { FieldKey, Recipe } from '../recipes/types';
import { stripAge, type FoundListing } from '../search/results';

export interface RemovalField {
  selector: string;
  key: string;
  label: string;
  /** What is typed or selected on the page. */
  value: string;
  /** What the user sees, for example "California" for "CA". */
  shown: string;
  type: string;
  /** True when this detail may be new to the broker: the user must approve it. */
  needsApproval: boolean;
  /** Required by the form. Unapproved optional details are left out. */
  required: boolean;
  warning?: string;
}

export interface RemovalPlan {
  listingId: string;
  siteId: string;
  siteName: string;
  listingName: string;
  listingUrl?: string;
  /** auto: the app fills and sends the form. guided: the user follows steps. */
  mode: 'auto' | 'guided';
  formUrl: string;
  fields: RemovalField[];
  steps: string[];
  errors: string[];
  /** Shown when the recipe hasn't been confirmed by a volunteer test yet. */
  draftNote?: string;
}

const labelFor = (key: FieldKey): string =>
  key === 'middle_name'
    ? 'Middle name'
    : key === 'phone'
      ? 'Phone'
      : key === 'listing_url'
        ? 'Listing link'
        : PROFILE_LABELS[key];

function onListing(key: string, value: string, listing: FoundListing): boolean {
  const lower = value.toLowerCase();
  if (key === 'first_name' || key === 'last_name' || key === 'full_name') {
    return listing.name.toLowerCase().includes(lower);
  }
  if (key === 'state') {
    const full = (US_STATES[value] ?? '').toLowerCase();
    return listing.cities.some((c) => {
      const last = (c.split(',').pop() ?? '').trim().toLowerCase();
      return last === lower || (full !== '' && last === full);
    });
  }
  if (key === 'city') return listing.cities.some((c) => c.toLowerCase().startsWith(lower));
  return false;
}

export function buildRemovalPlan(
  recipe: Recipe,
  profile: Profile,
  listing: FoundListing,
): RemovalPlan {
  const removal = recipe.removal;
  const fillable =
    removal.method === 'web-form' && (removal.fields?.length ?? 0) > 0 && !!removal.submit;
  const plan: RemovalPlan = {
    listingId: listing.id,
    siteId: recipe.id,
    siteName: recipe.name,
    listingName: stripAge(listing.name) || listing.name,
    listingUrl: listing.link,
    mode: fillable ? 'auto' : 'guided',
    formUrl: removal.form_url ?? removal.entry_url,
    fields: [],
    steps: removal.manual_steps ?? [],
    errors: [],
  };
  if (recipe.status !== 'ready') {
    plan.draftNote =
      "This broker's recipe hasn't been confirmed by a volunteer test yet. If the page asks for anything the app doesn't expect, the window stays open for you to finish.";
  }

  for (const field of removal.fields ?? []) {
    const key = field.value;
    let value: string | undefined;
    if (key === 'state') value = profile.state;
    else if (key === 'listing_url') value = listing.link;
    else if (key !== 'middle_name' && key !== 'phone') value = profileValue(profile, key);
    if (value === undefined || value === '') {
      if (field.required) plan.errors.push(`This form needs your ${labelFor(key).toLowerCase()}.`);
      continue;
    }
    if (field.minimal_value) value = field.minimal_value;
    const label = labelFor(key);
    const shown = key === 'state' ? (US_STATES[value] ?? value) : value;

    let needsApproval = false;
    let warning: string | undefined;
    if (field.disclosure === 'listing') {
      if (!onListing(key, value, listing)) {
        needsApproval = true;
        warning = `Your listing on ${recipe.name} doesn't show this ${label.toLowerCase()}, so sharing it may tell them something new.`;
      }
    } else if (field.disclosure === 'extra') {
      needsApproval = true;
      warning =
        key === 'email'
          ? `${recipe.name} may not have this email yet. A masked email is safer.`
          : `${recipe.name} may not have this yet.`;
    } else {
      needsApproval = true;
      warning = `We don't know whether ${recipe.name} already has this.`;
    }
    plan.fields.push({
      selector: field.selector,
      key,
      label,
      value,
      shown,
      type: field.type,
      needsApproval,
      required: field.required ?? false,
      warning,
    });
  }
  return plan;
}

/**
 * Applies the user's approvals. Required details that weren't approved block
 * sending; optional ones are simply left out of the form.
 */
export function applyApprovals(
  plan: RemovalPlan,
  approvedKeys: string[],
): { fields: RemovalField[]; missing: string[] } {
  const approved = new Set(approvedKeys);
  const ok = (f: RemovalField): boolean => !f.needsApproval || approved.has(f.key);
  return {
    fields: plan.fields.filter(ok),
    missing: plan.fields.filter((f) => f.required && !ok(f)).map((f) => f.label),
  };
}
