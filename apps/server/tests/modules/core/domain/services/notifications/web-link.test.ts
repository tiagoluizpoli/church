import { describe, expect, it } from 'vitest';
import { webLink } from '@/modules/core/domain/services/notifications/web-link';

const CHURCH = '11111111-1111-4111-8111-111111111111';

describe('webLink', () => {
  it.each([
    ['a plain path', '/app/billing', `/app/billing?church=${CHURCH}`],
    [
      'a path with its own query',
      '/app/schedules?cycleId=c1&ministryIds=m1,m2',
      `/app/schedules?cycleId=c1&ministryIds=m1,m2&church=${CHURCH}`,
    ],
    ['a path with a hash', '/app#today', `/app?church=${CHURCH}#today`],
    [
      'a path with both',
      '/app/schedules?view=board#a?b',
      `/app/schedules?view=board&church=${CHURCH}#a?b`,
    ],
  ])('names the Church on %s', (_case, path, expected) => {
    expect(
      webLink({ baseUrl: 'https://app.test/', path, churchId: CHURCH }),
    ).toBe(`https://app.test${expected}`);
  });

  it('leaves a link outside every Church as it is', () => {
    expect(
      webLink({
        baseUrl: 'https://app.test',
        path: '/invitations/church/i1',
        churchId: null,
      }),
    ).toBe('https://app.test/invitations/church/i1');
  });
});
