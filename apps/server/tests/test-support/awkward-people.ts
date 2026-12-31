import { parseInstant } from '@lunalabs/time';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import {
  buildChurchInvitation,
  buildSentInvitationEmail,
  type SeededInvitationClosure,
} from '@/seeds/builders/invitation';
import {
  type BuildMinistryInvitationInput,
  buildMinistryInvitation,
} from '@/seeds/builders/ministry';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
import type { AwkwardMinistries } from '@/tests/test-support/awkward-ministries';

const CREATED = new Date('2026-01-05T12:00:00.000Z');
const PAST = new Date('2026-02-05T12:00:00.000Z');
const CLOSED = new Date('2026-01-20T12:00:00.000Z');
const FAR = new Date('2099-01-01T00:00:00.000Z');
const LEFT = parseInstant({ value: '2026-01-01T00:00:00.000Z' });

/** Nobody here may reach the awkward leader, or a leader of one of their Ministries. */
export const OUTSIDERS = [
  'awkward-nowhere',
  'awkward-admin-nowhere',
  'awkward-elsewhere',
  'awkward-in-archived',
  'awkward-in-foreign',
  'awkward-ended',
  'awkward-left',
] as const;

/** The Outsiders no active Ministry of the Church has. */
export const IN_NO_MINISTRY = OUTSIDERS.filter(
  (key) => key !== 'awkward-elsewhere',
);

export const awkwardEmail = (key: string) => `${key}@awkward.test`;
export const awkwardMemberId = (key: string) => `member-${key}`;

/** Every address and id an admin invitation carries, and no Ministry leader may read. */
export const ADMIN_OFFER_SECRETS = [
  'secret-open',
  'secret-expired',
  'secret-revoked',
  'secret-declined',
  'secret-accepted',
] as const;

export interface AddAwkwardPeopleInput {
  db: AnyDrizzleDb;
  churchId: string;
  otherChurchId: string;
  awkward: AwkwardMinistries;
  /** Sends every invitation. */
  inviterId: string;
}

export interface AwkwardPeople {
  /** Of led Ministries, each paired with an admin invitation. */
  pairedIds: string[];
}

interface PersonInput {
  key: string;
  accessLevel?: 'admin' | 'member';
  retired?: boolean;
  serves?: {
    ministryId: string;
    level?: 'leader' | 'volunteer';
    ended?: boolean;
  }[];
}

/**
 * Beside `addAwkwardMinistries`: the people and invitations a leader must learn
 * nothing of, next to the ones they see only in part.
 */
export async function addAwkwardPeople({
  db,
  churchId,
  otherChurchId,
  awkward: { ledIds, archivedId, foreignId, servedId },
  inviterId,
}: AddAwkwardPeopleInput): Promise<AwkwardPeople> {
  const [firstLed = '', secondLed = '', thirdLed = ''] = ledIds;

  const person = async ({
    key,
    accessLevel = 'member',
    retired,
    serves = [],
  }: PersonInput) => {
    await buildUser({ db, id: key, name: key, email: awkwardEmail(key) });
    await buildChurchMembership({
      db,
      id: awkwardMemberId(key),
      churchId,
      userId: key,
      accessLevel,
    });
    if (serves.length === 0) return;
    const leftAt = retired ? LEFT : undefined;
    const { id: volunteerId } = await buildVolunteer({
      db,
      churchId,
      userId: key,
      leftAt,
    });
    for (const { ministryId, level = 'volunteer', ended } of serves) {
      await buildMinistryMembership({
        db,
        churchId,
        volunteerId,
        ministryId,
        ministryAccessLevel: level,
        status: ended ? 'inactive' : 'active',
        leftAt: ended ? LEFT : undefined,
        roleIds: [],
      });
    }
  };

  await person({ key: 'awkward-nowhere' });
  await person({ key: 'awkward-admin-nowhere', accessLevel: 'admin' });
  await person({
    key: 'awkward-elsewhere',
    serves: [{ ministryId: servedId, level: 'leader' }],
  });
  await person({
    key: 'awkward-in-archived',
    serves: [{ ministryId: archivedId, level: 'leader' }],
  });
  await person({
    key: 'awkward-in-foreign',
    serves: [{ ministryId: foreignId, level: 'leader' }],
  });
  await person({
    key: 'awkward-ended',
    serves: [{ ministryId: firstLed, ended: true }],
  });
  await person({
    key: 'awkward-left',
    retired: true,
    serves: [{ ministryId: firstLed }],
  });
  // Seen by the leader, but only in part.
  await person({
    key: 'awkward-admin-inside',
    accessLevel: 'admin',
    serves: [{ ministryId: firstLed }],
  });
  await person({
    key: 'awkward-both-sides',
    serves: [
      { ministryId: firstLed },
      { ministryId: servedId, level: 'leader' },
      { ministryId: archivedId },
    ],
  });
  await person({
    key: 'awkward-second-leader',
    serves: [
      { ministryId: firstLed, level: 'leader' },
      { ministryId: secondLed },
    ],
  });
  // The database allows it, and the old acceptance could write it.
  await person({
    key: 'awkward-twice',
    serves: [{ ministryId: thirdLed }, { ministryId: thirdLed }],
  });
  await buildVolunteer({
    db,
    churchId: otherChurchId,
    userId: 'awkward-nowhere',
  });

  const churchOffer = (offer: {
    id: string;
    accessLevel?: 'admin' | 'member';
    expiresAt?: Date;
    closure?: SeededInvitationClosure;
    ofChurchId?: string;
  }) =>
    buildChurchInvitation({
      db,
      id: offer.id,
      churchId: offer.ofChurchId ?? churchId,
      email: awkwardEmail(offer.id),
      accessLevel: offer.accessLevel ?? 'admin',
      inviterId,
      createdAt: CREATED,
      expiresAt: offer.expiresAt ?? FAR,
      closure: offer.closure,
    });
  const ministryOffer = (
    offer: Pick<BuildMinistryInvitationInput, 'ministryId'> &
      Partial<BuildMinistryInvitationInput>,
  ) =>
    buildMinistryInvitation({
      db,
      churchId,
      inviterId,
      ministryAccessLevel: 'volunteer',
      createdAt: CREATED,
      expiresAt: FAR,
      ...offer,
    });

  const byInviter = { at: CLOSED, byId: inviterId };
  await churchOffer({ id: 'secret-open' });
  await churchOffer({ id: 'secret-expired', expiresAt: PAST });
  await churchOffer({
    id: 'secret-revoked',
    closure: { state: 'revoked', ...byInviter },
  });
  await churchOffer({
    id: 'secret-declined',
    closure: { state: 'declined', at: CLOSED },
  });
  await churchOffer({
    id: 'secret-accepted',
    closure: { state: 'accepted', ...byInviter },
  });
  await churchOffer({ id: 'other-church', ofChurchId: otherChurchId });

  // Admin invitations paired with Ministry Invitations: one in a led Ministry,
  // one in two Ministries of which one is led, one whose Church half is closed,
  // and one in a Ministry not led.
  await churchOffer({ id: 'pair-led' });
  await churchOffer({ id: 'pair-two' });
  await churchOffer({
    id: 'pair-closed',
    closure: { state: 'revoked', ...byInviter },
  });
  await churchOffer({ id: 'pair-hidden' });
  const paired = [
    await ministryOffer({
      ministryId: firstLed,
      churchInvitationId: 'pair-led',
    }),
    await ministryOffer({
      ministryId: secondLed,
      churchInvitationId: 'pair-two',
      ministryAccessLevel: 'leader',
    }),
    await ministryOffer({
      ministryId: firstLed,
      churchInvitationId: 'pair-closed',
    }),
  ];
  await ministryOffer({
    ministryId: servedId,
    churchInvitationId: 'pair-two',
  });
  await ministryOffer({
    ministryId: servedId,
    churchInvitationId: 'pair-hidden',
  });
  // The one email of a pair goes out with its Church half.
  for (const churchInvitationId of ['pair-led', 'pair-hidden', 'secret-open']) {
    await buildSentInvitationEmail({
      db,
      churchId,
      churchInvitationId,
      queuedAt: LEFT,
    });
  }

  // Plain offers: in every state where the leader leads, and in the Ministries
  // they don't, the archived one's history included.
  await churchOffer({ id: 'plain-led', accessLevel: 'member' });
  await ministryOffer({
    ministryId: thirdLed,
    churchInvitationId: 'plain-led',
  });
  const closedOffers = [
    { expiresAt: PAST },
    { status: 'rejected', declinedAt: CLOSED },
    { status: 'accepted', acceptedAt: CLOSED },
    {
      status: 'canceled',
      canceledAt: CLOSED,
      canceledById: inviterId,
      cancelReason: 'manual',
    },
  ] as const;
  for (const ministryId of [firstLed, servedId, archivedId, foreignId]) {
    for (const closed of closedOffers) {
      await ministryOffer({
        ministryId,
        inviteeUserId: 'awkward-twice',
        ...closed,
      });
    }
    // An open one ends with its Ministry, but the row stays.
    await ministryOffer({
      ministryId,
      inviteeUserId: 'awkward-second-leader',
      ministryAccessLevel: 'leader',
    });
  }
  return { pairedIds: paired.map(({ id }) => id) };
}
