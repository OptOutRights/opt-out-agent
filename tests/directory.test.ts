import { describe, expect, it } from 'vitest';
import { findBroker, hostOf, searchGroups, type DirectoryBroker } from '../src/directory/directory';
import { engineSearchUrl } from '../src/search/url';

const broker = (domain: string, category = 'People Search', sensitivity = 5): DirectoryBroker => ({
  name: domain,
  domain,
  category,
  sensitivity,
  optOutUrl: `https://${domain}/optout`,
});

describe('broker directory', () => {
  const directory = [
    broker('spokeo.com'),
    broker('usphonebook.com'),
    broker('acxiom.com', 'Marketing'),
  ];

  it('reads the host name of a link, without www', () => {
    expect(hostOf('https://www.Spokeo.com/John-Smith')).toBe('spokeo.com');
    expect(hostOf('javascript:alert(1)')).toBe(undefined);
    expect(hostOf('not a link')).toBe(undefined);
  });

  it('finds the broker for a link, including subdomains', () => {
    expect(findBroker(directory, 'https://www.spokeo.com/John-Smith')?.domain).toBe('spokeo.com');
    expect(findBroker(directory, 'https://people.spokeo.com/x')?.domain).toBe('spokeo.com');
    expect(findBroker(directory, 'https://notspokeo.com/x')).toBe(undefined);
    expect(findBroker(directory, 'https://example.org/')).toBe(undefined);
  });

  it('groups people-search sites and skips the ones the app searches itself', () => {
    const many = Array.from({ length: 23 }, (_, i) => broker(`site${i}.com`));
    const groups = searchGroups([...many, broker('usphonebook.com')], ['usphonebook.com']);
    expect(groups.map((g) => g.length)).toEqual([10, 10, 3]);
    expect(groups.flat()).not.toContain('usphonebook.com');
    expect(searchGroups(directory, [])).toEqual([['spokeo.com', 'usphonebook.com']]);
  });

  it("puts general sites first and keeps only the user's own state's sites", () => {
    const list = [
      broker('californiaarrests.org', 'People Search', 9),
      broker('arkansasarrests.org', 'People Search', 9),
      broker('arizonacourtrecords.us', 'People Search', 9),
      broker('spokeo.com', 'People Search', 7),
    ];
    expect(searchGroups(list, [], 'CA').flat()).toEqual(['spokeo.com', 'californiaarrests.org']);
    expect(searchGroups(list, []).flat()).toEqual(['spokeo.com']);
    expect(
      searchGroups([broker('flarrests.org'), broker('caarrests.org')], [], 'CA').flat(),
    ).toEqual(['caarrests.org']);
    // "arkansas" contains "kansas": the longer state name wins.
    expect(searchGroups([broker('arkansasarrests.org')], [], 'KS').flat()).toEqual([]);
  });

  it('limits a search engine query to the given broker sites', () => {
    const url = engineSearchUrl('google', { full_name: 'Ada Lee', city: 'Oakland' }, [
      'spokeo.com',
      'whitepages.com',
    ]);
    expect(decodeURIComponent(url!.split('q=')[1]!)).toBe(
      '"Ada Lee" Oakland (site:spokeo.com OR site:whitepages.com)',
    );
  });
});
