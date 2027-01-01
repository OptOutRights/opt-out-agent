// Opt Out Rights' directory of public data brokers (recipes/directory.json).
// Used to recognise a link the user found, and to focus search engine queries
// on broker sites. Source: github.com/OptOutRights/broker-directory (CC BY 4.0).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { US_STATES } from '../profile/profile';

export interface DirectoryBroker {
  name: string;
  /** Host name without "www.", for example "usphonebook.com". */
  domain: string;
  category?: string;
  sensitivity: number;
  optOutUrl?: string;
  email?: string;
}

const isBroker = (b: unknown): b is DirectoryBroker => {
  const x = b as DirectoryBroker;
  return (
    typeof x === 'object' &&
    x !== null &&
    typeof x.name === 'string' &&
    typeof x.domain === 'string' &&
    /^[a-z0-9.-]+$/.test(x.domain) &&
    (x.optOutUrl === undefined || x.optOutUrl.startsWith('https://'))
  );
};

/** Reads <recipesDir>/directory.json. A missing or broken file gives an empty list. */
export function loadDirectory(recipesDir: string): DirectoryBroker[] {
  try {
    const data = JSON.parse(readFileSync(path.join(recipesDir, 'directory.json'), 'utf8')) as {
      brokers?: unknown[];
    };
    return (data.brokers ?? []).filter(isBroker);
  } catch {
    return [];
  }
}

/** The host name of an https or http link, without "www.". */
export function hostOf(link: string): string | undefined {
  try {
    const url = new URL(link.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
    return url.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

/** The directory broker a link belongs to (its domain or a subdomain of it). */
export function findBroker(
  directory: DirectoryBroker[],
  link: string,
): DirectoryBroker | undefined {
  const host = hostOf(link);
  if (!host) return undefined;
  return directory.find((b) => host === b.domain || host.endsWith(`.${b.domain}`));
}

const squash = (s: string): string => s.toLowerCase().replace(/[^a-z]/g, '');
const STATE_WORDS = Object.values(US_STATES).map(squash);
/** The state a domain is about, for sites like "californiaarrests.org". */
const stateOf = (domain: string): string | undefined => {
  const d = squash(domain);
  // Short forms, such as "flarrests.org" for Florida.
  const code = /^([a-z]{2})(arrest|court|record|inmate|mugshot|warrant)/.exec(d)?.[1];
  const byCode = code ? US_STATES[code.toUpperCase()] : undefined;
  if (byCode) return squash(byCode);
  return STATE_WORDS.filter((s) => d.includes(s)).sort((a, b) => b.length - a.length)[0];
};

/**
 * People-search domains in groups, for site: searches. General sites come
 * first (most sensitive first), then sites about the user's own state only.
 * Domains the app already searches itself are left out.
 */
export function searchGroups(
  directory: DirectoryBroker[],
  skipDomains: string[],
  state?: string,
  size = 10,
): string[][] {
  const stateName = state ? (US_STATES[state.toUpperCase()] ?? state) : undefined;
  const mine = stateName ? squash(stateName) : undefined;
  const people = directory.filter(
    (b) => b.category === 'People Search' && !skipDomains.includes(b.domain),
  );
  const domains = [
    ...people.filter((b) => !stateOf(b.domain)),
    ...people.filter((b) => mine !== undefined && stateOf(b.domain) === mine),
  ].map((b) => b.domain);
  const groups: string[][] = [];
  for (let i = 0; i < domains.length; i += size) groups.push(domains.slice(i, i + size));
  return groups;
}
