import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { ChurchScopedRequestSchemas as ChurchScopedRequestSchemasOf } from '@/modules/core/domain/notification-kinds';
import {
  schedulingNotificationKindDataSchemas as notificationKindDataSchemas,
  type SchedulingNotificationKind,
  schedulingNotificationDeliveryFactsSchemas,
  schedulingNotificationRequestDataSchemas,
} from '@/modules/scheduling/domain/scheduling-notification-kinds';

/** Scheduling's stored outbox schemas, every one carrying the Church identity. */
type ChurchScopedRequestSchemas =
  ChurchScopedRequestSchemasOf<SchedulingNotificationKind>;

describe('notification kinds', () => {
  it('enqueues identifiers only, rejecting anything else', () => {
    const identity = { churchLogoUrl: null, churchAccent: '#112233' };
    const ids = {
      checkId: '33333333-3333-4333-8333-333333333333',
      cycleId: '11111111-1111-4111-8111-111111111111',
      ministryId: '22222222-2222-4222-8222-222222222222',
    };

    expect(
      schedulingNotificationRequestDataSchemas.availability_opened.parse({
        ...ids,
        ...identity,
      }),
    ).toEqual({ ...ids, ...identity });
    // The Church identity is required (each field nullable) on every Church kind.
    expect(() =>
      schedulingNotificationRequestDataSchemas.availability_opened.parse(ids),
    ).toThrow();
    expect(() =>
      schedulingNotificationRequestDataSchemas.availability_opened.parse({
        ...ids,
        ...identity,
        ministryId: 'Worship',
      }),
    ).toThrow();
    expect(() =>
      schedulingNotificationRequestDataSchemas.schedule_published.parse({}),
    ).toThrow();
    // N2 names at least one led Ministry, by id only.
    expect(() =>
      schedulingNotificationRequestDataSchemas.cycle_ready_to_prepare.parse({
        cycleId: ids.cycleId,
        ...identity,
        ministryIds: [],
      }),
    ).toThrow();
    expect(() =>
      schedulingNotificationRequestDataSchemas.cycle_ready_to_prepare.parse({
        cycleId: ids.cycleId,
        ...identity,
        ministryIds: ['Worship'],
      }),
    ).toThrow();
  });
});

describe('Swap request cover kinds', () => {
  const identity = { churchLogoUrl: null, churchAccent: '#112233' };
  const shift = {
    eventTitle: 'Culto',
    roleName: 'Violão',
    sectorName: 'Palco',
    startsAt: '2026-12-13T13:30:00.000Z',
    endsAt: '2026-12-13T15:00:00.000Z',
  };
  const covered = {
    swapRequestId: '33333333-3333-4333-8333-333333333333',
    ministryId: '22222222-2222-4222-8222-222222222222',
    ministryName: 'Louvor',
    leaderName: 'Lídia',
    churchTimezone: 'America/Sao_Paulo',
    shift,
  };
  const placed = {
    assignmentId: '44444444-4444-4444-8444-444444444444',
    ministryId: '22222222-2222-4222-8222-222222222222',
    ministryName: 'Louvor',
    churchTimezone: 'America/Sao_Paulo',
    shift,
  };

  it('freezes the covered requester facts, with the leader message optional', () => {
    expect(
      schedulingNotificationRequestDataSchemas.swap_request_covered.parse({
        ...covered,
        churchName: 'Igreja',
        ...identity,
      }),
    ).toEqual({ ...covered, churchName: 'Igreja', ...identity });
    expect(
      notificationKindDataSchemas.swap_request_covered.parse({
        ...covered,
        message: 'Obrigada por avisar',
      }),
    ).toEqual({ ...covered, message: 'Obrigada por avisar' });
    // The Church identity is stamped on every enqueue.
    expect(() =>
      schedulingNotificationRequestDataSchemas.swap_request_covered.parse({
        ...covered,
        churchName: 'Igreja',
      }),
    ).toThrow();
    const { leaderName: _leader, ...withoutLeader } = covered;
    expect(() =>
      notificationKindDataSchemas.swap_request_covered.parse(withoutLeader),
    ).toThrow();
  });

  it('freezes the newly placed facts and never carries who was replaced', () => {
    expect(
      schedulingNotificationRequestDataSchemas.swap_request_placed.parse({
        ...placed,
        message: 'Bem-vinda',
        churchName: 'Igreja',
        ...identity,
      }),
    ).toEqual({
      ...placed,
      message: 'Bem-vinda',
      churchName: 'Igreja',
      ...identity,
    });
    const leaked = {
      ...placed,
      volunteerName: 'Fábio',
      requesterName: 'Fábio',
      replacedVolunteerName: 'Fábio',
      leaderName: 'Lídia',
    };
    expect(
      notificationKindDataSchemas.swap_request_placed.parse(leaked),
    ).toEqual(placed);
    expect(
      schedulingNotificationDeliveryFactsSchemas.swap_request_placed.parse({
        ...leaked,
        churchName: 'Igreja',
        ...identity,
        actionUrl: 'https://app.church.test/app/my-schedule/x',
      }),
    ).toEqual({
      ...placed,
      churchName: 'Igreja',
      ...identity,
      actionUrl: 'https://app.church.test/app/my-schedule/x',
    });
  });
});

describe('Church identity on every Church-scoped kind (type-checked)', () => {
  it('refuses a kind persisted without the Church identity snapshot', () => {
    const withoutIdentity = z.object({ churchName: z.string() });
    const kind = 'swap_request';
    const schemas: ChurchScopedRequestSchemas = {
      ...schedulingNotificationRequestDataSchemas,
      // @ts-expect-error: the logo URL and accent are required on every kind.
      [kind]: withoutIdentity,
    };

    expect(Object.keys(schemas)).toEqual(
      Object.keys(schedulingNotificationRequestDataSchemas),
    );
  });
});
