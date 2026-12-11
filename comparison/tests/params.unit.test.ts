import { describe, expect, test } from 'bun:test';
import { fillRoute } from '@/params';

const ENTITIES = {
  slug: 'igreja-semente',
  ministryId: 'm-1',
  cycleId: 'c-1',
  invitationId: 'ci-1',
  ministryInvitationId: 'mi-1',
};

describe('fillRoute', () => {
  test('a route without parameters is its own URL', () => {
    expect(fillRoute('/app/people', ENTITIES)).toBe('/app/people');
  });

  test('each parameter takes the persona entity of that name', () => {
    expect(
      fillRoute('/app/schedules/$ministryId/$cycleId/assign', ENTITIES),
    ).toBe('/app/schedules/m-1/c-1/assign');
  });

  test('an invitation id under a ministry segment is the ministry invitation', () => {
    expect(fillRoute('/app/invitations/ministry/$invitationId', ENTITIES)).toBe(
      '/app/invitations/ministry/mi-1',
    );
    expect(fillRoute('/invitations/church/$invitationId', ENTITIES)).toBe(
      '/invitations/church/ci-1',
    );
  });

  test('the invitation kind is always a Church invitation', () => {
    expect(
      fillRoute(
        '/app/people/invitations/$invitationKind/$invitationId',
        ENTITIES,
      ),
    ).toBe('/app/people/invitations/church/ci-1');
  });

  test('refuses a parameter no seeded entity fills, naming it', () => {
    expect(() => fillRoute('/app/billing/$planId', ENTITIES)).toThrow(
      '$planId',
    );
  });
});
