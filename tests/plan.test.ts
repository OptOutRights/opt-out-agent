import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SEARCH_ENGINES } from '../src/plan/engines';
import { approveSearchPlan, buildSearchPlan, type RecipeForPlan } from '../src/plan/plan';
import type { Profile } from '../src/profile/profile';
import { loadRecipes } from '../src/recipes/load';

const profile: Profile = {
  first_name: 'Ada',
  last_name: 'Lee',
  email: 'a@example.org',
  state: 'CA',
};

const recipes: RecipeForPlan[] = [
  {
    id: 'freesearch',
    name: 'Free Search',
    website: 'https://free.example',
    search: { method: 'url-template', sends: ['first_name', 'last_name', 'state'] },
  },
  {
    id: 'needscity',
    name: 'Needs City',
    website: 'https://city.example',
    search: { method: 'url-template', sends: ['first_name', 'last_name', 'city'] },
  },
  { id: 'paid', name: 'Paid', website: 'https://paid.example', search: { method: 'none' } },
  {
    id: 'blocked',
    name: 'Blocked',
    website: 'https://blocked.example',
    search: { method: 'manual' },
  },
];

describe('buildSearchPlan', () => {
  const plan = buildSearchPlan(recipes, SEARCH_ENGINES, profile);
  const site = (id: string) => plan.find((s) => s.id === id)!;

  it('lists every broker and search engine', () => {
    expect(plan.map((s) => s.id).sort()).toEqual([
      'bing',
      'blocked',
      'freesearch',
      'google',
      'needscity',
      'paid',
    ]);
  });

  it("shows exactly what each searchable broker would receive, from the recipe's search.sends", () => {
    expect(site('freesearch').canSearch).toBe(true);
    expect(site('freesearch').details.map((d) => [d.key, d.value, d.required])).toEqual([
      ['first_name', 'Ada', true],
      ['last_name', 'Lee', true],
      ['state', 'California', true],
    ]);
  });

  it("explains why a site can't be searched", () => {
    expect(site('needscity').canSearch).toBe(false);
    expect(site('needscity').reason).toContain('city');
    expect(site('paid').reason).toContain('paid');
    expect(site('blocked').reason).toContain('blocks automated searches');
  });

  it('lets search engines skip optional details the user did not enter', () => {
    expect(site('google').details.map((d) => [d.key, d.required])).toEqual([
      ['full_name', true],
      ['state', false],
    ]);
  });

  it('never includes the email address in any search', () => {
    expect(plan.flatMap((s) => s.details).some((d) => d.key === 'email')).toBe(false);
  });
});

describe('approveSearchPlan', () => {
  const plan = buildSearchPlan(recipes, SEARCH_ENGINES, profile);

  it('includes only ticked sites and ticked details', () => {
    const { approved, errors } = approveSearchPlan(plan, [
      { siteId: 'freesearch', keys: ['first_name', 'last_name', 'state'] },
      { siteId: 'google', keys: ['full_name'] },
    ]);
    expect(errors).toEqual([]);
    expect(approved).toEqual([
      {
        siteId: 'freesearch',
        name: 'Free Search',
        kind: 'broker',
        sends: { first_name: 'Ada', last_name: 'Lee', state: 'California' },
      },
      { siteId: 'google', name: 'Google', kind: 'search-engine', sends: { full_name: 'Ada Lee' } },
    ]);
  });

  it('refuses sites that cannot be searched or do not exist', () => {
    const { approved, errors } = approveSearchPlan(plan, [
      { siteId: 'paid', keys: [] },
      { siteId: 'nope', keys: [] },
    ]);
    expect(approved).toEqual([]);
    expect(errors).toHaveLength(2);
  });

  it('refuses a site whose required detail was unticked, instead of searching with less', () => {
    const { approved, errors } = approveSearchPlan(plan, [
      { siteId: 'freesearch', keys: ['first_name', 'last_name'] },
    ]);
    expect(approved).toEqual([]);
    expect(errors[0]).toContain('state');
  });

  it('ignores details that are not in the plan', () => {
    const { approved } = approveSearchPlan(plan, [
      { siteId: 'google', keys: ['full_name', 'email' as never] },
    ]);
    expect(approved[0].sends).toEqual({ full_name: 'Ada Lee' });
  });
});

describe('the real recipes', () => {
  it('load and build a plan', () => {
    const { recipes: real, skipped } = loadRecipes(path.resolve(__dirname, '../recipes'));
    expect(skipped).toEqual([]);
    expect(buildSearchPlan(real, SEARCH_ENGINES, profile).length).toBe(
      real.length + SEARCH_ENGINES.length,
    );
  });
});
