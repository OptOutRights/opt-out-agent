import { describe, expect, it } from 'vitest';
import { buildSearchUrl, engineSearchUrl, slug } from '../src/search/url';
import { findAge, saysNotFound, stripAge } from '../src/search/results';
import { isRecipeUrl, type Recipe } from '../src/recipes/types';

describe('search addresses', () => {
  it('turns approved details into a broker search URL', () => {
    const url = buildSearchUrl('https://www.usphonebook.com/{first_name}-{last_name}/{state}', {
      first_name: 'Ada',
      last_name: "O'Neil Lee",
      state: 'California',
    });
    expect(url).toBe('https://www.usphonebook.com/ada-o-neil-lee/california');
  });

  it('accepts a two-letter state code', () => {
    expect(buildSearchUrl('https://x.example/{state}', { state: 'NY' })).toBe(
      'https://x.example/new-york',
    );
  });

  it('refuses to build a URL with a detail that was not approved', () => {
    expect(buildSearchUrl('https://x.example/{first_name}/{city}', { first_name: 'Ada' })).toBe(
      undefined,
    );
  });

  it('removes accents and odd characters', () => {
    expect(slug('  José  María ')).toBe('jose-maria');
  });

  it('builds search engine queries only from approved details', () => {
    expect(engineSearchUrl('bing', { full_name: 'Ada Lee', state: 'California' })).toBe(
      'https://www.bing.com/search?q=%22Ada%20Lee%22%20California',
    );
    expect(engineSearchUrl('bing', {})).toBe(undefined);
    expect(engineSearchUrl('unknown', { full_name: 'Ada Lee' })).toBe(undefined);
  });
});

describe('reading results', () => {
  it('finds ages and strips them from names', () => {
    expect(findAge(['John B Smith, Age 52'])).toBe(52);
    expect(findAge(['44 years old'])).toBe(44);
    expect(findAge(['Born in 1980'])).toBe(undefined);
    expect(stripAge('John B Smith, Age 52')).toBe('John B Smith');
  });

  it('recognises "no results" pages', () => {
    expect(saysNotFound('0 Public Records Found for Zz', ['0 Public Records Found'])).toBe(true);
    expect(saysNotFound('250 Public Records Found', ['0 Public Records Found'])).toBe(false);
    expect(saysNotFound('Results: 0 Public Records Found', ['0 Public Records Found'])).toBe(true);
  });
});

describe('recipe addresses', () => {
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
    },
  } as Recipe;

  it('allows only the broker’s own https pages', () => {
    expect(isRecipeUrl(recipe, 'https://www.usphonebook.com/john-smith/california')).toBe(true);
    expect(isRecipeUrl(recipe, 'https://privacy.usphonebook.com/confirm?t=1')).toBe(true);
    expect(isRecipeUrl(recipe, 'http://www.usphonebook.com/')).toBe(false);
    expect(isRecipeUrl(recipe, 'https://usphonebook.com.evil.example/')).toBe(false);
    expect(isRecipeUrl(recipe, 'https://evil.example/?u=usphonebook.com')).toBe(false);
    expect(isRecipeUrl(recipe, 'not a url')).toBe(false);
  });
});
