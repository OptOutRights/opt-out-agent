import { describe, expect, it } from 'vitest';
import { matchResult } from '../src/match/match';
import type { Profile } from '../src/profile/profile';

const ada: Profile = {
  first_name: 'Ada',
  last_name: 'Lee',
  email: 'a@example.org',
  city: 'Oakland',
  state: 'CA',
  age: '30-39',
};
const result = (name: string, cities: string[] = []) => ({ name, ages: [], cities, relatives: [] });

describe('matching', () => {
  it('rates a result with the same name, age and city as likely', () => {
    const m = matchResult(ada, result('Ada M Lee, Age 34', ['Oakland, CA', 'Fresno, CA']));
    expect(m.level).toBe('likely');
    expect(m.reasons.join(' ')).toContain('Oakland');
  });

  it('rates a same-name result without other evidence as possible', () => {
    expect(matchResult(ada, result('Ada Lee')).level).toBe('possible');
  });

  it('rates a different name as unlikely', () => {
    expect(matchResult(ada, result('Adam Leeds, Age 34')).level).toBe('unlikely');
  });

  it('rates an age outside the range as unlikely', () => {
    const m = matchResult(ada, result('Ada Lee, Age 71', ['Oakland, CA']));
    expect(m.level).toBe('unlikely');
    expect(m.reasons.join(' ')).toContain('outside your range');
  });

  it('handles 70+ and accents', () => {
    const old: Profile = {
      first_name: 'José',
      last_name: 'Núñez',
      email: 'j@example.org',
      age: '70+',
    };
    expect(matchResult(old, result('Jose Nunez, Age 81')).level).toBe('likely');
  });

  it('reads places shown with labels, ages or as lists', () => {
    for (const shown of [
      'Lives in: Oakland CA',
      'Age 34 - Oakland, CA',
      'Fresno CA, Oakland CA',
      'Oakland, California | United States',
    ]) {
      const m = matchResult(ada, result('Ada Lee', [shown]));
      expect(m.level, shown).toBe('likely');
      expect(m.reasons, shown).toContain('Lists your state.');
    }
  });

  it('does not match part of a longer place name or a word in a label', () => {
    const m = matchResult(ada, result('Ada Lee', ['Lives in: West Oaklandia, IN']));
    expect(m.level).toBe('possible');
    expect(m.reasons).not.toContain('Lists your state.');
  });
});
