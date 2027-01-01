// Search engines the app can check for the user's listings. Like broker
// searches, they receive what is searched for, so they appear in the search
// plan and need the user's approval.

import type { ProfileKey } from '../profile/profile';

export interface SearchEngine {
  id: string;
  name: string;
  website: string;
  /** Details always sent. */
  sends: ProfileKey[];
  /** Details sent only if the user entered them and leaves them ticked. */
  optional: ProfileKey[];
}

export const SEARCH_ENGINES: SearchEngine[] = [
  {
    id: 'google',
    name: 'Google',
    website: 'https://www.google.com',
    sends: ['full_name'],
    optional: ['city', 'state'],
  },
  {
    id: 'bing',
    name: 'Bing',
    website: 'https://www.bing.com',
    sends: ['full_name'],
    optional: ['city', 'state'],
  },
];
