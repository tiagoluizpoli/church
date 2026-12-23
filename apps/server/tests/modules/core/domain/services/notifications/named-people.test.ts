import { describe, expect, it } from 'vitest';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import {
  namedPeopleWithout,
  resolveNamedPeople,
  withoutName,
} from '@/modules/core/domain/services/notifications/named-people';
import type { NamedPerson } from '@/modules/core/domain/services/notifications/named-people.types';

const MARIA = UserId.from('user-maria');
const JOAO = UserId.from('user-joao');
const DELETED = 'Conta excluída';

const declared = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request: { requester: { names: ['volunteerName'], words: ['note'] } },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: {
    actor: { names: ['actorName'], words: ['message'], ids: ['actorId'] },
  },
};

const maria: NamedPerson = {
  userId: MARIA,
  names: ['actorName', 'ministryOffers.inviterName'],
  words: ['message'],
  ids: ['actorId'],
};

describe('resolveNamedPeople', () => {
  it('records each declared part with who plays it', () => {
    expect(
      resolveNamedPeople({
        declared,
        kind: 'ministry_removed',
        named: { actor: MARIA },
      }),
    ).toEqual([
      {
        userId: MARIA,
        names: ['actorName'],
        words: ['message'],
        ids: ['actorId'],
      },
    ]);
  });

  it('fills an empty list for a field kind the part does not declare', () => {
    expect(
      resolveNamedPeople({
        declared,
        kind: 'swap_request',
        named: { requester: MARIA },
      }),
    ).toEqual([
      { userId: MARIA, names: ['volunteerName'], words: ['note'], ids: [] },
    ]);
  });

  it('records nobody for a part nobody plays, or a message naming none', () => {
    expect(
      resolveNamedPeople({
        declared,
        kind: 'swap_request',
        named: { requester: null },
      }),
    ).toEqual([]);
    expect(resolveNamedPeople({ declared, kind: 'event_cancelled' })).toEqual(
      [],
    );
  });

  it('refuses a part the kind does not declare', () => {
    expect(() =>
      resolveNamedPeople({
        declared,
        kind: 'event_cancelled',
        named: { admin: MARIA },
      }),
    ).toThrow('Notification kind "event_cancelled" declares no "admin"');
  });
});

describe('namedPeopleWithout', () => {
  it('drops only the deleted person', () => {
    const joao: NamedPerson = { ...maria, userId: JOAO };
    expect(
      namedPeopleWithout({ namedPeople: [maria, joao], userId: MARIA }),
    ).toEqual([joao]);
  });
});

describe('withoutName', () => {
  const clean = (value: unknown) =>
    withoutName({ value, entry: maria, deletedName: DELETED, name: 'Maria' });

  it('replaces the name, removes their words and empties their IDs', () => {
    expect(
      clean({
        actorName: 'Maria',
        actorId: MARIA,
        message: 'minha mãe está internada',
        ministryName: 'Louvor',
      }),
    ).toEqual({ actorName: DELETED, actorId: null, ministryName: 'Louvor' });
  });

  it('adds no field the value does not hold', () => {
    expect(clean({ ministryName: 'Louvor' })).toEqual({
      ministryName: 'Louvor',
    });
  });

  it('replaces a name in a list only where it is theirs', () => {
    expect(
      clean({
        ministryOffers: [
          { inviterName: 'Maria' },
          { inviterName: 'João' },
          'not an object',
        ],
      }),
    ).toEqual({
      ministryOffers: [
        { inviterName: DELETED },
        { inviterName: 'João' },
        'not an object',
      ],
    });
    expect(clean({ ministryOffers: 'none' })).toEqual({
      ministryOffers: 'none',
    });
  });

  it('leaves what is not an object as it is', () => {
    expect(clean(undefined)).toBeUndefined();
    expect(clean(['Maria'])).toEqual(['Maria']);
  });
});
