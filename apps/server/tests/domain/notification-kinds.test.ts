import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  type ChurchScopedRequestSchemas,
  NOTIFICATION_KIND_OPTIONS,
  type NotificationKindCategories,
  type NotificationMinistryIdReaders,
  notificationCategoryOf,
  notificationDeliveryFactsSchemas,
  notificationKindCategories,
  notificationKindDataSchemas,
  notificationMinistryIdReaders,
  notificationMinistryIds,
  notificationRequestDataSchemas,
} from '@/domain/notification-kinds';
import { notificationKindCases } from '@/tests/domain/notification-kind-cases';

describe('notification kinds', () => {
  it('keeps the retained scheduling kinds and N2, and none of the dropped ones', () => {
    expect([...NOTIFICATION_KIND_OPTIONS].sort()).toEqual([
      'availability_opened',
      'availability_reminder',
      'cycle_ready_to_prepare',
      'event_cancelled',
      'event_changed',
      'ministry_added',
      'ministry_invitation',
      'ministry_leader_level_changed',
      'ministry_removed',
      'schedule_published',
      'schedule_updated',
      'swap_request',
      'swap_request_answered',
      'swap_request_covered',
      'swap_request_placed',
    ]);
    for (const dropped of [
      'assignment_added',
      'assignment_changed',
      'assignment_removed',
      'availability_conflict',
      'assignment_reminder',
    ]) {
      expect(NOTIFICATION_KIND_OPTIONS).not.toContain(dropped);
    }
  });

  it('enqueues identifiers only, rejecting anything else', () => {
    const identity = { churchLogoUrl: null, churchAccent: '#112233' };
    const ids = {
      checkId: '33333333-3333-4333-8333-333333333333',
      cycleId: '11111111-1111-4111-8111-111111111111',
      ministryId: '22222222-2222-4222-8222-222222222222',
    };

    expect(
      notificationRequestDataSchemas.availability_opened.parse({
        ...ids,
        ...identity,
      }),
    ).toEqual({ ...ids, ...identity });
    // The Church identity is required (each field nullable) on every Church kind.
    expect(() =>
      notificationRequestDataSchemas.availability_opened.parse(ids),
    ).toThrow();
    expect(() =>
      notificationRequestDataSchemas.availability_opened.parse({
        ...ids,
        ...identity,
        ministryId: 'Worship',
      }),
    ).toThrow();
    expect(() =>
      notificationRequestDataSchemas.schedule_published.parse({}),
    ).toThrow();
    // N2 names at least one led Ministry, by id only.
    expect(() =>
      notificationRequestDataSchemas.cycle_ready_to_prepare.parse({
        cycleId: ids.cycleId,
        ...identity,
        ministryIds: [],
      }),
    ).toThrow();
    expect(() =>
      notificationRequestDataSchemas.cycle_ready_to_prepare.parse({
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
      notificationRequestDataSchemas.swap_request_covered.parse({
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
      notificationRequestDataSchemas.swap_request_covered.parse({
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
      notificationRequestDataSchemas.swap_request_placed.parse({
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
      notificationDeliveryFactsSchemas.swap_request_placed.parse({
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

describe('Removed from a Ministry kind', () => {
  const identity = { churchLogoUrl: null, churchAccent: '#112233' };
  const ids = {
    membershipId: '55555555-5555-4555-8555-555555555555',
    ministryId: '22222222-2222-4222-8222-222222222222',
  };
  const actorId = 'user-ada';

  it('enqueues identifiers and the optional message only, never display facts', () => {
    expect(
      notificationRequestDataSchemas.ministry_removed.parse({
        ...ids,
        actorId,
        message: 'Obrigado por tudo',
        ministryName: 'Louvor',
        actorName: 'Ada',
        ...identity,
      }),
    ).toEqual({ ...ids, actorId, message: 'Obrigado por tudo', ...identity });
    expect(
      notificationRequestDataSchemas.ministry_removed.parse({
        ...ids,
        actorId,
        ...identity,
      }),
    ).toEqual({ ...ids, actorId, ...identity });
    expect(() =>
      notificationRequestDataSchemas.ministry_removed.parse({
        ...ids,
        actorId,
      }),
    ).toThrow();
    expect(() =>
      notificationRequestDataSchemas.ministry_removed.parse({
        ...ids,
        ...identity,
      }),
    ).toThrow();
  });

  it('stores the Ministry and remover names resolved at delivery, with the message optional', () => {
    const stored = { ...ids, ministryName: 'Louvor', actorName: 'Ada' };
    expect(notificationKindDataSchemas.ministry_removed.parse(stored)).toEqual(
      stored,
    );
    expect(
      notificationDeliveryFactsSchemas.ministry_removed.parse({
        ...stored,
        message: 'Obrigado',
        churchName: 'Igreja',
        ...identity,
        actionUrl: 'https://app.church.test/app',
      }),
    ).toEqual({
      ...stored,
      message: 'Obrigado',
      churchName: 'Igreja',
      ...identity,
      actionUrl: 'https://app.church.test/app',
    });
    const { actorName: _actor, ...withoutActor } = stored;
    expect(() =>
      notificationKindDataSchemas.ministry_removed.parse(withoutActor),
    ).toThrow();
  });
});

describe('Leader level changed kind', () => {
  const identity = { churchLogoUrl: null, churchAccent: '#112233' };
  const ids = {
    membershipId: '55555555-5555-4555-8555-555555555555',
    ministryId: '22222222-2222-4222-8222-222222222222',
  };

  it('enqueues identifiers and the new level only, never display facts', () => {
    for (const ministryAccessLevel of ['leader', 'volunteer'] as const) {
      expect(
        notificationRequestDataSchemas.ministry_leader_level_changed.parse({
          ...ids,
          ministryAccessLevel,
          ministryName: 'Louvor',
          ...identity,
        }),
      ).toEqual({ ...ids, ministryAccessLevel, ...identity });
    }
    expect(() =>
      notificationRequestDataSchemas.ministry_leader_level_changed.parse({
        ...ids,
        ministryAccessLevel: 'admin',
        ...identity,
      }),
    ).toThrow();
    expect(() =>
      notificationRequestDataSchemas.ministry_leader_level_changed.parse({
        ...ids,
        ministryAccessLevel: 'leader',
      }),
    ).toThrow();
  });

  it('stores the Ministry name resolved at delivery next to the new level', () => {
    const stored = {
      ...ids,
      ministryAccessLevel: 'leader',
      ministryName: 'Louvor',
    };
    expect(
      notificationKindDataSchemas.ministry_leader_level_changed.parse(stored),
    ).toEqual(stored);
    expect(
      notificationDeliveryFactsSchemas.ministry_leader_level_changed.parse({
        ...stored,
        churchName: 'Igreja',
        ...identity,
        actionUrl: 'https://app.church.test/app',
      }),
    ).toEqual({
      ...stored,
      churchName: 'Igreja',
      ...identity,
      actionUrl: 'https://app.church.test/app',
    });
    const { ministryName: _name, ...withoutName } = stored;
    expect(() =>
      notificationKindDataSchemas.ministry_leader_level_changed.parse(
        withoutName,
      ),
    ).toThrow();
  });
});

describe('Added to a Ministry kind', () => {
  const identity = { churchLogoUrl: null, churchAccent: '#112233' };
  const ids = {
    membershipId: '55555555-5555-4555-8555-555555555555',
    ministryId: '22222222-2222-4222-8222-222222222222',
  };
  const actorId = 'user-ada';

  it('enqueues identifiers only, never display facts', () => {
    expect(
      notificationRequestDataSchemas.ministry_added.parse({
        ...ids,
        actorId,
        ministryName: 'Louvor',
        actorName: 'Ada',
        ministryAccessLevel: 'volunteer',
        roleNames: ['Vocal'],
        ...identity,
      }),
    ).toEqual({ ...ids, actorId, ...identity });
    expect(() =>
      notificationRequestDataSchemas.ministry_added.parse({ ...ids, actorId }),
    ).toThrow();
    expect(() =>
      notificationRequestDataSchemas.ministry_added.parse({
        ...ids,
        ...identity,
      }),
    ).toThrow();
  });

  it('stores the Ministry, the adder, the level and the Role names resolved at delivery', () => {
    const stored = {
      ...ids,
      ministryName: 'Louvor',
      actorName: 'Ada',
      ministryAccessLevel: 'volunteer',
      roleNames: ['Vocal', 'Violão'],
    };
    expect(notificationKindDataSchemas.ministry_added.parse(stored)).toEqual(
      stored,
    );
    expect(
      notificationDeliveryFactsSchemas.ministry_added.parse({
        ...stored,
        churchName: 'Igreja',
        ...identity,
        actionUrl: 'https://app.church.test/app',
      }),
    ).toEqual({
      ...stored,
      churchName: 'Igreja',
      ...identity,
      actionUrl: 'https://app.church.test/app',
    });
    for (const missing of [
      'actorName',
      'ministryName',
      'ministryAccessLevel',
      'roleNames',
    ] as const) {
      const { [missing]: _gone, ...partial } = stored;
      expect(() =>
        notificationKindDataSchemas.ministry_added.parse(partial),
      ).toThrow();
    }
  });
});

describe('Church identity on every Church-scoped kind (type-checked)', () => {
  it('refuses a kind persisted without the Church identity snapshot', () => {
    const withoutIdentity = z.object({ churchName: z.string() });
    const kind = 'swap_request';
    const schemas: ChurchScopedRequestSchemas = {
      ...notificationRequestDataSchemas,
      // @ts-expect-error: the logo URL and accent are required on every kind.
      [kind]: withoutIdentity,
    };

    expect(Object.keys(schemas)).toEqual(
      Object.keys(notificationRequestDataSchemas),
    );
  });
});

describe('the category and Ministries each inbox kind names', () => {
  it.each(
    Object.entries(notificationKindCases).map(([kind, kindCase]) => ({
      kind,
      ...kindCase,
    })),
  )('$kind is filed under $category and names $ministryIds', ({
    payload,
    category,
    ministryIds,
  }) => {
    expect(notificationCategoryOf({ kind: payload.kind })).toBe(category);
    expect(notificationMinistryIds({ payload })).toEqual(ministryIds);
  });
});

describe('inbox data stored before a field existed (owner decided in #1537)', () => {
  const offer = {
    ministryInvitationId: '51000000-0000-4000-8000-000000000001',
    ministryId: '22222222-2222-4222-8222-222222222222',
    ministryName: 'Kids',
  };
  const availability = {
    cycleId: '11111111-1111-4111-8111-111111111111',
    ministryId: '22222222-2222-4222-8222-222222222222',
    ministryName: 'Louvor',
    cycleName: 'Dezembro',
    cycleStartDate: '2026-12-01',
    cycleEndDate: '2026-12-31',
  };
  const cancelledShift = {
    eventTitle: 'Culto',
    roleName: 'Violão',
    sectorName: 'Palco',
    startsAt: '2026-12-13T13:30:00.000Z',
    endsAt: '2026-12-13T15:00:00.000Z',
  };

  it.each([
    ['an invitation without its offer facts', 'ministry_invitation', offer],
    [
      'an availability notice without its check',
      'availability_opened',
      availability,
    ],
    [
      'an Event cancellation whose Shift names no Ministry',
      'event_cancelled',
      {
        cycleId: '11111111-1111-4111-8111-111111111111',
        eventId: '33333333-3333-4333-8333-333333333333',
        eventTitle: 'Culto',
        start: '2026-12-13T13:00:00.000Z',
        churchTimezone: 'America/Sao_Paulo',
        shifts: [cancelledShift],
      },
    ],
  ] as const)('refuses %s', (_name, kind, data) => {
    expect(notificationKindDataSchemas[kind].safeParse(data).success).toBe(
      false,
    );
  });
});

describe('category and Ministry ids on every inbox kind (type-checked)', () => {
  it('refuses a kind left without a category', () => {
    const { event_cancelled: _cancelled, ...withoutCancelled } =
      notificationKindCategories;
    // @ts-expect-error: every inbox kind needs its category.
    const categories: NotificationKindCategories = withoutCancelled;

    expect(Object.keys(categories)).toHaveLength(
      NOTIFICATION_KIND_OPTIONS.length - 1,
    );
  });

  it('refuses a kind left without a Ministry id reader', () => {
    const { swap_request: _swapRequest, ...withoutSwapRequest } =
      notificationMinistryIdReaders;
    // @ts-expect-error: every inbox kind needs its Ministry id reader.
    const readers: NotificationMinistryIdReaders = withoutSwapRequest;

    expect(Object.keys(readers)).toHaveLength(
      NOTIFICATION_KIND_OPTIONS.length - 1,
    );
  });
});
