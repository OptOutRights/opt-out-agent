import { describe, expect, it } from 'vitest';
import { applyApprovals, buildRemovalPlan } from '../src/removal/removal-plan';
import { fillScript } from '../src/removal/fill';
import type { Profile } from '../src/profile/profile';
import type { Recipe } from '../src/recipes/types';
import type { FoundListing } from '../src/search/results';

const recipe = {
  id: 'usp',
  name: 'USPhonebook',
  website: 'https://www.usphonebook.com',
  status: 'draft',
  search: { method: 'url-template' },
  removal: {
    method: 'web-form',
    entry_url: 'https://www.usphonebook.com/opt-out',
    form_url: 'https://privacy.usphonebook.com/optout',
    submit: "button[type='submit']",
    fields: [
      {
        selector: '#firstName',
        value: 'first_name',
        type: 'text',
        required: true,
        disclosure: 'listing',
      },
      {
        selector: '#lastName',
        value: 'last_name',
        type: 'text',
        required: true,
        disclosure: 'listing',
      },
      { selector: '#email', value: 'email', type: 'email', required: true, disclosure: 'extra' },
      { selector: '#state', value: 'state', type: 'select', required: true, disclosure: 'listing' },
      { selector: '#city', value: 'city', type: 'text', disclosure: 'unknown' },
    ],
  },
} as Recipe;

const profile: Profile = {
  first_name: 'Ada',
  last_name: 'Lee',
  email: 'mask@relay.example',
  state: 'CA',
  city: 'Oakland',
};
const listing: FoundListing = {
  id: 'usp-0',
  siteId: 'usp',
  siteName: 'USPhonebook',
  name: 'Ada M Lee, Age 34',
  ages: [],
  cities: ['Oakland, CA'],
  relatives: [],
  link: 'https://www.usphonebook.com/ada-lee/UABC',
};

describe('removal plan', () => {
  it('fills from the profile and flags details the listing does not show', () => {
    const plan = buildRemovalPlan(recipe, profile, listing);
    expect(plan.mode).toBe('auto');
    expect(plan.draftNote).toBeDefined();
    const byKey = Object.fromEntries(plan.fields.map((f) => [f.key, f]));
    expect(byKey.first_name!.needsApproval).toBe(false);
    expect(byKey.state!.needsApproval).toBe(false);
    expect(byKey.state!.value).toBe('CA');
    expect(byKey.state!.shown).toBe('California');
    expect(byKey.email!.needsApproval).toBe(true);
    expect(byKey.email!.warning).toContain('masked');
    expect(byKey.city!.needsApproval).toBe(true);
  });

  it('flags a state the listing does not show', () => {
    const moved = buildRemovalPlan(recipe, { ...profile, state: 'TX' }, listing);
    const state = moved.fields.find((f) => f.key === 'state')!;
    expect(state.needsApproval).toBe(true);
    expect(state.warning).toContain('may tell them something new');
  });

  it('blocks sending until required details are approved, and drops unapproved optional ones', () => {
    const plan = buildRemovalPlan(recipe, profile, listing);
    expect(applyApprovals(plan, []).missing).toEqual(['Email']);
    const ok = applyApprovals(plan, ['email']);
    expect(ok.missing).toEqual([]);
    expect(ok.fields.map((f) => f.key)).toEqual(['first_name', 'last_name', 'email', 'state']);
  });

  it('reports a missing required detail', () => {
    const plan = buildRemovalPlan(
      recipe,
      { first_name: 'Ada', last_name: 'Lee', email: 'a@b.example' },
      listing,
    );
    expect(plan.errors).toEqual(['This form needs your state.']);
  });

  it('uses guided steps when the recipe is manual', () => {
    const manual = {
      ...recipe,
      removal: { ...recipe.removal, method: 'manual', manual_steps: ['Open it'] },
    } as Recipe;
    const plan = buildRemovalPlan(manual, profile, listing);
    expect(plan.mode).toBe('guided');
    expect(plan.steps).toEqual(['Open it']);
  });

  it('passes values to the page as data, not code', () => {
    const script = fillScript([
      { selector: '#x', key: 'first_name', value: "'); alert(1); ('", type: 'text' },
    ]);
    expect(script).toContain(JSON.stringify("'); alert(1); ('"));
  });
});
