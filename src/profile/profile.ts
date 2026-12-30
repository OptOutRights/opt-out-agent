// The user's details for one session. Held in memory only; never written to disk.

export type ProfileKey =
  'first_name' | 'last_name' | 'full_name' | 'email' | 'city' | 'state' | 'age';

export interface Profile {
  first_name: string;
  last_name: string;
  email: string;
  city?: string;
  /** Two-letter US state code, for example "CA". */
  state?: string;
  /** An age range, for example "30-39". Never an exact birth date. */
  age?: string;
}

export const PROFILE_LABELS: Record<ProfileKey, string> = {
  first_name: 'First name',
  last_name: 'Last name',
  full_name: 'Full name',
  email: 'Email',
  city: 'City',
  state: 'State',
  age: 'Age range',
};

export const US_STATES: Record<string, string> = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  DC: 'District of Columbia',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
};

export const AGE_RANGES = ['18-29', '30-39', '40-49', '50-59', '60-69', '70+'];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_LENGTH = 100;

export interface ProfileResult {
  profile?: Profile;
  errors: string[];
}

/** Checks raw input from the profile screen and returns a clean profile or a list of problems. */
export function parseProfile(input: unknown): ProfileResult {
  const errors: string[] = [];
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const text = (key: string): string => {
    const value = raw[key];
    return typeof value === 'string' ? value.trim().slice(0, MAX_LENGTH) : '';
  };

  const first_name = text('first_name');
  const last_name = text('last_name');
  const email = text('email');
  const city = text('city');
  const state = text('state').toUpperCase();
  const age = text('age');

  if (!first_name) errors.push('Enter your first name.');
  if (!last_name) errors.push('Enter your last name.');
  if (!email) errors.push('Enter an email address.');
  else if (!EMAIL.test(email)) errors.push('Enter a valid email address.');
  if (state && !(state in US_STATES)) errors.push('Choose a state from the list.');
  if (age && !AGE_RANGES.includes(age)) errors.push('Choose an age range from the list.');

  if (errors.length > 0) return { errors };

  const profile: Profile = { first_name, last_name, email };
  if (city) profile.city = city;
  if (state) profile.state = state;
  if (age) profile.age = age;
  return { profile, errors };
}

/** The value of a profile key, or undefined if the user did not enter it. */
export function profileValue(profile: Profile, key: ProfileKey): string | undefined {
  if (key === 'full_name') return `${profile.first_name} ${profile.last_name}`;
  if (key === 'state' && profile.state) return US_STATES[profile.state] ?? profile.state;
  const value = profile[key as keyof Profile];
  return value ? value : undefined;
}
