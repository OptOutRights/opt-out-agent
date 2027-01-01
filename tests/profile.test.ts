import { describe, expect, it } from 'vitest';
import { parseProfile, profileValue } from '../src/profile/profile';

describe('parseProfile', () => {
  it('accepts the three required details and trims spaces', () => {
    const { profile, errors } = parseProfile({
      first_name: ' Ada ',
      last_name: 'Lee',
      email: 'a@example.org',
    });
    expect(errors).toEqual([]);
    expect(profile).toEqual({ first_name: 'Ada', last_name: 'Lee', email: 'a@example.org' });
  });

  it('keeps optional details only when entered', () => {
    const { profile } = parseProfile({
      first_name: 'Ada',
      last_name: 'Lee',
      email: 'a@example.org',
      city: 'Austin',
      state: 'tx',
      age: '30-39',
    });
    expect(profile).toMatchObject({ city: 'Austin', state: 'TX', age: '30-39' });
  });

  it('reports missing or invalid details', () => {
    expect(parseProfile({}).errors).toHaveLength(3);
    expect(parseProfile({ first_name: 'A', last_name: 'L', email: 'nope' }).errors).toEqual([
      'Enter a valid email address.',
    ]);
    expect(
      parseProfile({ first_name: 'A', last_name: 'L', email: 'a@example.org', state: 'ZZ' }).errors,
    ).toEqual(['Choose a state from the list.']);
  });

  it('ignores input that is not an object', () => {
    expect(parseProfile('hello').profile).toBeUndefined();
  });

  it('shows the full state name and builds the full name', () => {
    const { profile } = parseProfile({
      first_name: 'Ada',
      last_name: 'Lee',
      email: 'a@example.org',
      state: 'CA',
    });
    expect(profileValue(profile!, 'state')).toBe('California');
    expect(profileValue(profile!, 'full_name')).toBe('Ada Lee');
    expect(profileValue(profile!, 'city')).toBeUndefined();
  });
});
