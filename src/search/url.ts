// Builds a broker's search address from its recipe template, using only the
// details the user approved in the search plan.

import { US_STATES, type ProfileKey } from '../profile/profile';

/** Lower case, with anything other than letters and digits turned into single hyphens. */
export function slug(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Fills {first_name}-style placeholders. Values are the approved details
 * (a state may be its full name or its two-letter code). Returns undefined if
 * a placeholder has no approved value, so nothing unapproved is ever sent.
 */
export function buildSearchUrl(
  template: string,
  approved: Partial<Record<ProfileKey, string>>,
): string | undefined {
  let missing = false;
  const url = template.replace(/\{([a-z_]+)\}/g, (_match, key: string) => {
    let value = approved[key as ProfileKey];
    if (value === undefined || value === '') {
      missing = true;
      return '';
    }
    if (key === 'state' && US_STATES[value.toUpperCase()]) value = US_STATES[value.toUpperCase()]!;
    return encodeURIComponent(slug(value));
  });
  return missing ? undefined : url;
}

/**
 * A search engine query for the user's own browser. With domains, it only
 * looks on those broker sites, for example ("Ada Lee" (site:a.com OR site:b.com)).
 */
export function engineSearchUrl(
  engineId: string,
  approved: Partial<Record<ProfileKey, string>>,
  domains: string[] = [],
): string | undefined {
  const name = approved.full_name;
  if (!name) return undefined;
  const sites = domains.length > 0 ? `(${domains.map((d) => `site:${d}`).join(' OR ')})` : '';
  const words = [`"${name}"`, approved.city, approved.state, sites].filter(Boolean).join(' ');
  const q = encodeURIComponent(words);
  if (engineId === 'google') return `https://www.google.com/search?q=${q}`;
  if (engineId === 'bing') return `https://www.bing.com/search?q=${q}`;
  return undefined;
}
