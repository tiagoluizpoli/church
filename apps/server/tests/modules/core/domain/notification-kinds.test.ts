import { describe, expect, it } from 'vitest';
import {
  coreNotificationDeliveryFactsSchemas,
  coreNotificationRequestDataSchemas,
  coreNotificationKindDataSchemas as notificationKindDataSchemas,
} from '@/modules/core/domain/notification-kinds';

describe('Removed from a Ministry kind', () => {
  const identity = { churchLogoUrl: null, churchAccent: '#112233' };
  const ids = {
    membershipId: '55555555-5555-4555-8555-555555555555',
    ministryId: '22222222-2222-4222-8222-222222222222',
  };
  const actorId = 'user-ada';

  it('enqueues identifiers and the optional message only, never display facts', () => {
    expect(
      coreNotificationRequestDataSchemas.ministry_removed.parse({
        ...ids,
        actorId,
        message: 'Obrigado por tudo',
        ministryName: 'Louvor',
        actorName: 'Ada',
        ...identity,
      }),
    ).toEqual({ ...ids, actorId, message: 'Obrigado por tudo', ...identity });
    expect(
      coreNotificationRequestDataSchemas.ministry_removed.parse({
        ...ids,
        actorId,
        ...identity,
      }),
    ).toEqual({ ...ids, actorId, ...identity });
    expect(() =>
      coreNotificationRequestDataSchemas.ministry_removed.parse({
        ...ids,
        actorId,
      }),
    ).toThrow();
    expect(() =>
      coreNotificationRequestDataSchemas.ministry_removed.parse({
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
      coreNotificationDeliveryFactsSchemas.ministry_removed.parse({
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
        coreNotificationRequestDataSchemas.ministry_leader_level_changed.parse({
          ...ids,
          ministryAccessLevel,
          ministryName: 'Louvor',
          ...identity,
        }),
      ).toEqual({ ...ids, ministryAccessLevel, ...identity });
    }
    expect(() =>
      coreNotificationRequestDataSchemas.ministry_leader_level_changed.parse({
        ...ids,
        ministryAccessLevel: 'admin',
        ...identity,
      }),
    ).toThrow();
    expect(() =>
      coreNotificationRequestDataSchemas.ministry_leader_level_changed.parse({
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
      coreNotificationDeliveryFactsSchemas.ministry_leader_level_changed.parse({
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
    // Optional, so every notice stored before it still reads.
    const whileOff = { ...stored, peopleOnly: true };
    expect(
      notificationKindDataSchemas.ministry_leader_level_changed.parse(whileOff),
    ).toEqual(whileOff);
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
      coreNotificationRequestDataSchemas.ministry_added.parse({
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
      coreNotificationRequestDataSchemas.ministry_added.parse({
        ...ids,
        actorId,
      }),
    ).toThrow();
    expect(() =>
      coreNotificationRequestDataSchemas.ministry_added.parse({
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
      coreNotificationDeliveryFactsSchemas.ministry_added.parse({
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
