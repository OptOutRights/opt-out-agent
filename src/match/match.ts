// Decides how likely a search result is to be the user. Plain rules, no AI.
// The user always makes the final call ("That's me" / "Not me").

import { US_STATES, type Profile } from '../profile/profile';
import { findAge, stripAge, type RawResult } from '../search/results';

export type MatchLevel = 'likely' | 'possible' | 'unlikely';

export interface MatchResult {
  level: MatchLevel;
  reasons: string[];
}

const words = (s: string): string[] =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9']+/)
    .filter(Boolean);

function ageInRange(age: number, range: string): boolean {
  if (range.endsWith('+')) return age >= Number(range.slice(0, -1));
  const [low, high] = range.split('-').map(Number);
  return low !== undefined && high !== undefined && age >= low && age <= high;
}

function cityMatches(cities: string[], city: string): boolean {
  const want = words(city).join(' ');
  return cities.some((c) => words(c.split(',')[0] ?? c).join(' ') === want);
}

function stateMatches(cities: string[], stateCode: string): boolean {
  const full = (US_STATES[stateCode] ?? '').toLowerCase();
  return cities.some((c) => {
    const last = (c.split(',').pop() ?? '').trim();
    return last.toUpperCase() === stateCode || last.toLowerCase() === full;
  });
}

export function matchResult(profile: Profile, result: RawResult): MatchResult {
  const reasons: string[] = [];
  const nameWords = words(stripAge(result.name));
  const first = words(profile.first_name)[0] ?? '';
  const last = words(profile.last_name);

  const lastOk = last.length > 0 && last.every((w) => nameWords.includes(w));
  const firstOk = nameWords[0] === first || nameWords.includes(first);
  if (!lastOk || !firstOk) {
    return { level: 'unlikely', reasons: ['The name is different from yours.'] };
  }
  reasons.push('Same first and last name.');

  let points = 0;
  let conflicts = 0;
  const age = findAge([result.name, ...result.ages]);
  if (profile.age && age !== undefined) {
    if (ageInRange(age, profile.age)) {
      points++;
      reasons.push(`Age ${age} is in your range (${profile.age}).`);
    } else {
      conflicts++;
      reasons.push(`Age ${age} is outside your range (${profile.age}).`);
    }
  }
  if (profile.city) {
    if (cityMatches(result.cities, profile.city)) {
      points++;
      reasons.push(`Lists your city (${profile.city}).`);
    } else if (result.cities.length > 0) {
      reasons.push(`Doesn't list your city (${profile.city}).`);
    }
  }
  if (profile.state && result.cities.length > 0) {
    if (stateMatches(result.cities, profile.state)) reasons.push('Lists your state.');
  }

  if (conflicts > 0) return { level: 'unlikely', reasons };
  return { level: points > 0 ? 'likely' : 'possible', reasons };
}

const ORDER: Record<MatchLevel, number> = { likely: 0, possible: 1, unlikely: 2 };
export const byLevel = (a: MatchLevel, b: MatchLevel): number => ORDER[a] - ORDER[b];
