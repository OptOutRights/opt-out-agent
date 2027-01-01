import { describe, expect, it } from 'vitest';
import { isDue, judgeRecheck, type TrackedRequest } from '../src/tracker/tracker';

const url = 'https://www.usphonebook.com/ada-lee/UABC';

describe('re-checks', () => {
  it('counts a missing page as removed', () => {
    expect(judgeRecheck(url, { status: 404, finalUrl: url, nameShown: false })).toBe('removed');
  });
  it('counts a redirect away from the listing as removed', () => {
    expect(
      judgeRecheck(url, {
        status: 200,
        finalUrl: 'https://www.usphonebook.com/',
        nameShown: false,
      }),
    ).toBe('removed');
  });
  it('counts the same page still showing the name as still listed', () => {
    expect(judgeRecheck(url, { status: 200, finalUrl: `${url}/`, nameShown: true })).toBe(
      'still-listed',
    );
  });
  it('counts the same page without the name as removed', () => {
    expect(judgeRecheck(url, { status: 200, finalUrl: url, nameShown: false })).toBe('removed');
  });
  it("reports blocked or failed loads as couldn't check", () => {
    for (const status of [0, 403, 429, 503]) {
      expect(judgeRecheck(url, { status, finalUrl: url, nameShown: false })).toBe('check-failed');
    }
  });
  it('waits a few days before re-checking', () => {
    const request: TrackedRequest = {
      id: '1',
      siteId: 'usp',
      siteName: 'USPhonebook',
      listingUrl: url,
      listingName: 'Ada M Lee',
      sentAt: '2026-12-01T00:00:00Z',
      status: 'sent',
    };
    expect(isDue(request, new Date('2026-12-02T00:00:00Z'))).toBe(false);
    expect(isDue(request, new Date('2026-12-05T00:00:00Z'))).toBe(true);
    expect(isDue({ ...request, status: 'removed' }, new Date('2027-01-01T00:00:00Z'))).toBe(false);
  });
});
