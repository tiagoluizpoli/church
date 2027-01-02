import { addChurchMember } from '@church/db';
import type { ObjectStorage } from '@lunalabs/file-storage';
import {
  addCalendarDays,
  type CalendarDay,
  type Instant,
  parseTimeOfDay,
  toInstant,
} from '@lunalabs/time';
import { hashPassword } from 'better-auth/crypto';
import type { NotificationKind } from '../../src/main/di/notification-kinds.types';
import { SEED_PERSONA_PASSWORD } from '../blueprints/credentials';
import { DEVELOPMENT_BLUEPRINT } from '../blueprints/development';
import type {
  ChurchDirectoryBlueprint,
  KeyPersona,
  MinistryBlueprint,
  MinistrySeat,
  Person,
} from '../blueprints/directory/types';
import type { MinistryStatesBlueprint } from '../blueprints/ministry-states';
import {
  buildChurchAddresses,
  buildChurchContactGroups,
  buildChurchContacts,
  buildChurchLegalProfile,
  buildChurchLogo,
  buildChurchSettings,
  buildChurchSlugHistory,
  buildChurchSocialLinks,
  buildNewChurchMemberships,
  buildProvisionedChurch,
  redeemChurchInvitation,
} from '../builders/church';
import { deriveSeedId } from '../builders/derived-id';
import {
  buildAuthenticatableUser,
  buildAuthenticatableUsers,
} from '../builders/identity';
import { buildMinistry, buildRole, buildSector } from '../builders/ministry';
import { buildNotification } from '../builders/notification';
import {
  buildMinistryMembership,
  buildMinistryMemberships,
  buildVolunteer,
  buildVolunteers,
  type MinistryMembershipSeed,
} from '../builders/volunteer';
import type { SeededChurchSummary, SeedRecipe, SeedWriter } from '../recipe';
import {
  loadGatherings,
  type SeededMinistryStructure,
} from './development-gatherings';
import {
  type LoadDevelopmentUpcomingCycleInput,
  loadDevelopmentHistory,
  type SeededHistoricalCycle,
} from './development-history';
import { loadDevelopmentInbox } from './development-inbox';
import { loadDevelopmentInvitations } from './development-invitations';
import { loadDevelopmentSwapBoard } from './development-swap-board';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';

export interface CreateDevelopmentRecipeInput {
  /** The day date-sensitive data is derived from; fixed for reproduction. */
  anchor: CalendarDay;
  /** Where the seeded logo is uploaded; without it the Church has no logo. */
  objectStorage?: ObjectStorage;
}

export interface DevelopmentRecipeResult {
  anchor: CalendarDay;
  church: SeededChurchSummary;
  secondChurch: SeededChurchSummary;
  keyPersonas: readonly KeyPersona[];
  /** The previous complete month before the anchor's, opened and published. */
  historicalCycle: SeededHistoricalCycle;
  /** Kids' published Cycle for the month after the anchor's, holding the Swap requests. */
  swapBoardCycle: SeededHistoricalCycle;
  /** What the upcoming-cycle step needs; loaded after verification. */
  upcoming: Omit<LoadDevelopmentUpcomingCycleInput, 'db'>;
}

/** Ids a blueprint does not name, keyed so the same entry always gets the same id. */
type SeededMinistryIds = SeededMinistryStructure;

interface ChurchDirectoryContext {
  db: SeedWriter;
  churchId: string;
  passwordHash: string;
  /** Every User this recipe created, across both Churches. */
  userIdByEmail: Map<string, string>;
}

interface PersonInput {
  context: ChurchDirectoryContext;
  person: Person;
}

async function buildPersonUser({
  context,
  person,
}: PersonInput): Promise<string> {
  const seededUser = await buildAuthenticatableUser({
    db: context.db,
    id: deriveSeedId({ kind: 'user', parentIds: [person.email] }),
    name: person.name,
    email: person.email,
    passwordHash: context.passwordHash,
  });
  context.userIdByEmail.set(seededUser.email, seededUser.id);
  return seededUser.id;
}

interface PeopleInput {
  context: ChurchDirectoryContext;
  people: readonly Person[];
}

/** `buildPersonUser` for many people at once, ids in the order given. */
async function buildPeopleUsers({
  context,
  people,
}: PeopleInput): Promise<string[]> {
  const seededUsers = await buildAuthenticatableUsers({
    db: context.db,
    passwordHash: context.passwordHash,
    users: people.map((person) => ({
      id: deriveSeedId({ kind: 'user', parentIds: [person.email] }),
      name: person.name,
      email: person.email,
    })),
  });
  for (const seededUser of seededUsers) {
    context.userIdByEmail.set(seededUser.email, seededUser.id);
  }
  return seededUsers.map((seededUser) => seededUser.id);
}

/** The User `buildPeopleUsers` created for a person. */
function userIdOf({ context, person }: PersonInput): string {
  return requireId({
    ids: context.userIdByEmail,
    key: person.email.toLowerCase(),
    description: `User ${person.email}`,
  });
}

interface BuildMinistryStructureInput {
  context: ChurchDirectoryContext;
  ministry: MinistryBlueprint;
}

async function buildMinistryStructure({
  context: { db, churchId },
  ministry,
}: BuildMinistryStructureInput): Promise<SeededMinistryIds> {
  const seeded = await buildMinistry({
    db,
    churchId,
    id: deriveSeedId({
      kind: 'ministry',
      parentIds: [churchId, ministry.name],
    }),
    name: ministry.name,
  });

  const roleIdByName = new Map<string, string>();
  for (const name of ministry.roles) {
    const seededRole = await buildRole({
      db,
      churchId,
      ministryId: seeded.id,
      id: deriveSeedId({ kind: 'role', parentIds: [seeded.id, name] }),
      name,
    });
    roleIdByName.set(name, seededRole.id);
  }

  const sectorIdByName = new Map<string, string>();
  for (const name of ministry.sectors) {
    const seededSector = await buildSector({
      db,
      churchId,
      ministryId: seeded.id,
      id: deriveSeedId({ kind: 'sector', parentIds: [seeded.id, name] }),
      name,
    });
    sectorIdByName.set(name, seededSector.id);
  }

  return { ministryId: seeded.id, roleIdByName, sectorIdByName };
}

/** A blueprint seat, planned before its Volunteer exists. */
interface PlannedSeat {
  ministry: SeededMinistryIds;
  email: string;
  seat: MinistrySeat<string>;
}

interface SeatVolunteerInput {
  context: ChurchDirectoryContext;
  ministry: SeededMinistryIds;
  volunteerId: string;
  seat: MinistrySeat<string>;
}

interface RequireIdInput {
  ids: Map<string, string>;
  key: string;
  description: string;
}

function requireId({ ids, key, description }: RequireIdInput): string {
  const id = ids.get(key);
  if (!id) {
    throw new Error(`Development blueprint names an unknown ${description}.`);
  }
  return id;
}

interface MembershipSeedInput {
  ministry: SeededMinistryIds;
  volunteerId: string;
  seat: MinistrySeat<string>;
}

/** The Ministry Membership a blueprint seat gives a Volunteer. */
function membershipSeedOf({
  ministry,
  volunteerId,
  seat,
}: MembershipSeedInput): MinistryMembershipSeed {
  return {
    volunteerId,
    ministryId: ministry.ministryId,
    id: deriveSeedId({
      kind: 'ministry-membership',
      parentIds: [ministry.ministryId, volunteerId],
    }),
    ministryAccessLevel: seat.ministryLeader ? 'leader' : 'volunteer',
    roleIds: seat.roles.map((name) =>
      requireId({
        ids: ministry.roleIdByName,
        key: name,
        description: `Role ${name}`,
      }),
    ),
  };
}

async function seatVolunteer({
  context: { db, churchId },
  ministry,
  volunteerId,
  seat,
}: SeatVolunteerInput): Promise<void> {
  await buildMinistryMembership({
    db,
    churchId,
    ...membershipSeedOf({ ministry, volunteerId, seat }),
  });
}

interface AddChurchMembershipInput {
  db: SeedWriter;
  churchId: string;
  userId: string;
}

/**
 * Direct-state, bulk-data purpose: a Volunteer's real origin is a redeemed
 * Ministry Invitation, a per-person HTTP journey a seed cannot drive at scale.
 */
async function addPlainChurchMembership({
  db,
  churchId,
  userId,
}: AddChurchMembershipInput): Promise<void> {
  await addChurchMember({
    db,
    churchId,
    userId,
    accessLevel: 'member',
    id: deriveSeedId({
      kind: 'church-membership',
      parentIds: [churchId, userId],
    }),
  });
}

export interface LoadChurchDirectoryInput {
  db: SeedWriter;
  blueprint: ChurchDirectoryBlueprint;
  passwordHash: string;
  userIdByEmail: Map<string, string>;
  objectStorage?: ObjectStorage;
  anchor: CalendarDay;
}

/** One loaded Church directory, as the planning data built on it needs it. */
export interface SeededChurchDirectory {
  church: SeededChurchSummary;
  ministries: Map<string, SeededMinistryIds>;
  volunteerIdByEmail: Map<string, string>;
}

export async function loadChurchDirectory({
  db,
  blueprint,
  passwordHash,
  userIdByEmail,
  objectStorage,
  anchor,
}: LoadChurchDirectoryInput): Promise<SeededChurchDirectory> {
  const { church, adminInvitationId } = await buildProvisionedChurch({
    db,
    id: deriveSeedId({ kind: 'church', parentIds: [blueprint.church.slug] }),
    ...blueprint.church,
    // The seeded slugs are the names' own: provisioning derives them from the name.
    slug: undefined,
    adminEmail: blueprint.churchAdmin.email,
    adminInvitationId: deriveSeedId({
      kind: 'church-admin-invitation',
      parentIds: [blueprint.church.slug],
    }),
    trialStartDay: anchor,
  });
  await buildChurchSettings({
    db,
    churchId: church.id,
    website: blueprint.church.website ?? null,
    accentColor: blueprint.church.accentColor ?? null,
  });
  await buildChurchSlugHistory({
    db,
    churchId: church.id,
    slugs: blueprint.church.previousSlugs ?? [],
  });
  const groupIds = await buildChurchContactGroups({
    db,
    churchId: church.id,
    names: blueprint.church.contactGroups ?? [],
  });
  await buildChurchContacts({
    db,
    churchId: church.id,
    contacts: blueprint.church.contacts ?? [],
    groupIds,
  });
  await buildChurchAddresses({
    db,
    churchId: church.id,
    addresses: blueprint.church.addresses ?? [],
  });
  await buildChurchSocialLinks({
    db,
    churchId: church.id,
    socialLinks: blueprint.church.socialLinks ?? [],
    groupIds,
  });
  await buildChurchLegalProfile({
    db,
    churchId: church.id,
    legalProfile: blueprint.church.legalProfile,
  });
  if (objectStorage && blueprint.church.logoSvg) {
    await buildChurchLogo({
      db,
      objectStorage,
      churchId: church.id,
      svg: blueprint.church.logoSvg,
    });
  }
  const context: ChurchDirectoryContext = {
    db,
    churchId: church.id,
    passwordHash,
    userIdByEmail,
  };

  // Church Provisioning's own origin: the ChurchAdmin redeems the invitation.
  const churchAdminId = await buildPersonUser({
    context,
    person: blueprint.churchAdmin,
  });
  await redeemChurchInvitation({
    db,
    invitationId: adminInvitationId,
    userId: churchAdminId,
    churchMembershipId: deriveSeedId({
      kind: 'church-membership',
      parentIds: [church.id, churchAdminId],
    }),
  });

  // Planned first and written a table at a time: one statement per table,
  // not per person, keeps the load fast against a distant database.
  const ministryIdsByName = new Map<string, SeededMinistryIds>();
  const people: Person[] = [];
  const seats: PlannedSeat[] = [];
  for (const ministry of blueprint.ministries) {
    const ministryIds = await buildMinistryStructure({ context, ministry });
    ministryIdsByName.set(ministry.name, ministryIds);
    for (const group of ministry.schedule) {
      for (const person of group.people) {
        people.push(person);
        seats.push({
          ministry: ministryIds,
          email: person.email,
          seat: group.seat,
        });
      }
    }
  }

  for (const group of blueprint.crossMinistry) {
    const ministryIds = ministryIdsByName.get(group.ministry.name);
    if (!ministryIds) {
      throw new Error(
        `Cross-Ministry seat names Ministry ${group.ministry.name}, which ${blueprint.church.slug} does not have.`,
      );
    }
    for (const email of group.emails) {
      seats.push({ ministry: ministryIds, email, seat: group.seat });
    }
  }

  const userIds = await buildPeopleUsers({ context, people });
  await buildNewChurchMemberships({
    db,
    churchId: church.id,
    accessLevel: 'member',
    memberships: userIds.map((userId) => ({
      userId,
      id: deriveSeedId({
        kind: 'church-membership',
        parentIds: [church.id, userId],
      }),
    })),
  });
  const volunteerIdByEmail = new Map(
    people.map((person) => [
      person.email,
      deriveSeedId({
        kind: 'volunteer',
        parentIds: [church.id, userIdOf({ context, person })],
      }),
    ]),
  );
  await buildVolunteers({
    db,
    churchId: church.id,
    volunteers: people.map((person) => ({
      userId: userIdOf({ context, person }),
      id: requireId({
        ids: volunteerIdByEmail,
        key: person.email,
        description: `Volunteer ${person.email}`,
      }),
    })),
  });
  await buildMinistryMemberships({
    db,
    churchId: church.id,
    memberships: seats.map(({ ministry, email, seat }) =>
      membershipSeedOf({
        ministry,
        volunteerId: requireId({
          ids: volunteerIdByEmail,
          key: email,
          description: `Volunteer ${email}`,
        }),
        seat,
      }),
    ),
  });

  return {
    church: { id: church.id, slug: church.slug },
    ministries: ministryIdsByName,
    volunteerIdByEmail,
  };
}

interface LoadMemberInboxInput {
  db: SeedWriter;
  anchor: CalendarDay;
  blueprint: ChurchDirectoryBlueprint;
  church: SeededChurchSummary;
  ministries: Map<string, SeededMinistryIds>;
  userIdByEmail: Map<string, string>;
}

interface MemberInboxDirectAddsInput {
  blueprint: ChurchDirectoryBlueprint;
}

/** A Ministry a leader added the ChurchAdmin to, and the Roles it granted. */
export interface MemberInboxDirectAdd {
  ministry: MinistryBlueprint;
  roleNames: readonly string[];
}

/**
 * The direct adds behind the ChurchAdmin's inbox: the Church's first two
 * Ministries, each granting its last-declared Role (Auxiliar in Kids, not
 * Líder) as a plain volunteer.
 */
export function memberInboxDirectAdds({
  blueprint,
}: MemberInboxDirectAddsInput): MemberInboxDirectAdd[] {
  return blueprint.ministries.slice(0, 2).map((ministry) => ({
    ministry,
    roleNames: ministry.roles.slice(-1),
  }));
}

interface MinistryLeaderInput {
  ministry: MinistryBlueprint;
}

/** The Ministry's first leader, who adds and removes its members. */
function firstLeader({ ministry }: MinistryLeaderInput): Person {
  const leader = ministry.schedule.find((group) => group.seat.ministryLeader)
    ?.people[0];
  if (!leader) {
    throw new Error(
      `Development blueprint Ministry ${ministry.name} has no leader.`,
    );
  }
  return leader;
}

interface FirstLeaderUserIdInput extends MinistryLeaderInput {
  userIdByEmail: Map<string, string>;
}

function firstLeaderUserId({
  ministry,
  userIdByEmail,
}: FirstLeaderUserIdInput): UserId {
  const { email } = firstLeader({ ministry });
  const id = requireId({
    ids: userIdByEmail,
    key: email,
    description: `User ${email}`,
  });
  return UserId.from(id);
}

interface NoonBeforeAnchorInput {
  anchor: CalendarDay;
  timeZone: string;
  days: number;
}

/** Noon in the Church Timezone, `days` before the anchor. */
function noonBeforeAnchor({
  anchor,
  timeZone,
  days,
}: NoonBeforeAnchorInput): Instant {
  return toInstant({
    day: addCalendarDays({ day: anchor, days: -days }),
    time: parseTimeOfDay({ value: '12:00' }),
    timeZone,
  });
}

/**
 * Seeds each ChurchAdmin's private inbox with one unread and one read
 * "added to a Ministry" Notification naming a Ministry of their own Church —
 * enough to see the bell, the unread count and the detail sheet, and never
 * another Church's inbox. Each points to the Ministry Membership the
 * Ministry's leader added them to, through a Volunteer profile of their own.
 * The ids are the ones the accepted invitations they replace had.
 */
async function loadMemberInbox({
  db,
  anchor,
  blueprint,
  church,
  ministries,
  userIdByEmail,
}: LoadMemberInboxInput): Promise<void> {
  const userId = requireId({
    ids: userIdByEmail,
    key: blueprint.churchAdmin.email,
    description: `User ${blueprint.churchAdmin.email}`,
  });
  const timeZone = blueprint.church.timezone;
  const adminVolunteer = await buildVolunteer({
    db,
    churchId: church.id,
    userId,
    id: deriveSeedId({
      kind: 'volunteer',
      parentIds: [church.id, userId],
    }),
  });
  for (const [
    index,
    { ministry: ministryBlueprint, roleNames },
  ] of memberInboxDirectAdds({ blueprint }).entries()) {
    const structure = requireMinistryIds({
      ministries,
      name: ministryBlueprint.name,
    });
    const addedAt = noonBeforeAnchor({ anchor, timeZone, days: 1 + index });
    const membership = await buildMinistryMembership({
      db,
      churchId: church.id,
      volunteerId: adminVolunteer.id,
      ministryId: structure.ministryId,
      id: deriveSeedId({
        kind: 'ministry-membership',
        parentIds: [structure.ministryId, adminVolunteer.id],
      }),
      ministryAccessLevel: 'volunteer',
      roleIds: roleNames.map((name) =>
        requireId({
          ids: structure.roleIdByName,
          key: name,
          description: `Role ${name}`,
        }),
      ),
    });
    await buildNotification({
      db,
      userId,
      churchId: church.id,
      id: deriveSeedId({
        kind: 'notification',
        parentIds: [church.id, userId, structure.ministryId],
      }),
      sourceOutboxId: deriveSeedId({
        kind: 'notification-outbox',
        parentIds: [church.id, userId, structure.ministryId],
      }),
      payload: {
        kind: 'ministry_added',
        data: {
          membershipId: membership.id,
          ministryId: structure.ministryId,
          ministryName: ministryBlueprint.name,
          actorName: firstLeader({ ministry: ministryBlueprint }).name,
          ministryAccessLevel: 'volunteer',
          roleNames: [...roleNames],
        },
      },
      named: {
        actor: firstLeaderUserId({
          ministry: ministryBlueprint,
          userIdByEmail,
        }),
      },
      createdAt: addedAt,
      readAt:
        index === 0
          ? undefined
          : noonBeforeAnchor({ anchor, timeZone, days: index }),
    });
  }
}

interface LoadMinistryStatesInput {
  context: ChurchDirectoryContext;
  anchor: CalendarDay;
  blueprint: ChurchDirectoryBlueprint;
  states: MinistryStatesBlueprint;
  ministries: Map<string, SeededMinistryIds>;
  volunteerIdByEmail: Map<string, string>;
}

interface MembershipNoticeIdsInput {
  churchId: string;
  userId: string;
  ministryId: string;
  kind: NotificationKind;
}

/** A membership notice's own id and the outbox row it was delivered from. */
function membershipNoticeIds({
  churchId,
  userId,
  ministryId,
  kind,
}: MembershipNoticeIdsInput): { id: string; sourceOutboxId: string } {
  const parentIds = [churchId, userId, ministryId, kind];
  return {
    id: deriveSeedId({ kind: 'notification', parentIds }),
    sourceOutboxId: deriveSeedId({ kind: 'notification-outbox', parentIds }),
  };
}

/**
 * What the Membros tab and the member inbox show beyond the schedules: a
 * Ministry nobody has joined, a Ministry leader with no Role, a Volunteer a
 * leader removed from a second Ministry with a message, and a leader the
 * ChurchAdmin made one.
 */
async function loadMinistryStates({
  context,
  anchor,
  blueprint,
  states,
  ministries,
  volunteerIdByEmail,
}: LoadMinistryStatesInput): Promise<void> {
  const { db, churchId, userIdByEmail } = context;
  const timeZone = blueprint.church.timezone;

  await buildMinistryStructure({ context, ministry: states.emptyMinistry });

  const { roleLessLeader } = states;
  const leaderUserId = await buildPersonUser({
    context,
    person: roleLessLeader.person,
  });
  await addPlainChurchMembership({ db, churchId, userId: leaderUserId });
  const leaderVolunteer = await buildVolunteer({
    db,
    churchId,
    userId: leaderUserId,
    id: deriveSeedId({
      kind: 'volunteer',
      parentIds: [churchId, leaderUserId],
    }),
  });
  await seatVolunteer({
    context,
    ministry: requireMinistryIds({
      ministries,
      name: roleLessLeader.ministry.name,
    }),
    volunteerId: leaderVolunteer.id,
    seat: { ministryLeader: true, roles: [] },
  });

  const { removal } = states;
  const removedFrom = requireMinistryIds({
    ministries,
    name: removal.ministry.name,
  });
  const removedVolunteerId = requireId({
    ids: volunteerIdByEmail,
    key: removal.email,
    description: `Volunteer ${removal.email}`,
  });
  const removedAt = noonBeforeAnchor({
    anchor,
    timeZone,
    days: removal.daysBeforeAnchor,
  });
  const ended = await buildMinistryMembership({
    db,
    churchId,
    volunteerId: removedVolunteerId,
    ministryId: removedFrom.ministryId,
    id: deriveSeedId({
      kind: 'ministry-membership',
      parentIds: [removedFrom.ministryId, removedVolunteerId],
    }),
    ministryAccessLevel: 'volunteer',
    status: 'inactive',
    leftAt: removedAt,
    roleIds: removal.roleNames.map((name) =>
      requireId({
        ids: removedFrom.roleIdByName,
        key: name,
        description: `Role ${name}`,
      }),
    ),
  });
  const removedUserId = requireId({
    ids: userIdByEmail,
    key: removal.email,
    description: `User ${removal.email}`,
  });
  await buildNotification({
    db,
    userId: removedUserId,
    churchId,
    ...membershipNoticeIds({
      churchId,
      userId: removedUserId,
      ministryId: removedFrom.ministryId,
      kind: 'ministry_removed',
    }),
    payload: {
      kind: 'ministry_removed',
      data: {
        membershipId: ended.id,
        ministryId: removedFrom.ministryId,
        ministryName: removal.ministry.name,
        actorName: firstLeader({ ministry: removal.ministry }).name,
        message: removal.message,
      },
    },
    named: {
      actor: firstLeaderUserId({ ministry: removal.ministry, userIdByEmail }),
    },
    createdAt: removedAt,
  });

  const { levelChange } = states;
  const changedIn = requireMinistryIds({
    ministries,
    name: levelChange.ministry.name,
  });
  const changedUserId = requireId({
    ids: userIdByEmail,
    key: levelChange.email,
    description: `User ${levelChange.email}`,
  });
  const changedVolunteerId = requireId({
    ids: volunteerIdByEmail,
    key: levelChange.email,
    description: `Volunteer ${levelChange.email}`,
  });
  await buildNotification({
    db,
    userId: changedUserId,
    churchId,
    ...membershipNoticeIds({
      churchId,
      userId: changedUserId,
      ministryId: changedIn.ministryId,
      kind: 'ministry_leader_level_changed',
    }),
    payload: {
      kind: 'ministry_leader_level_changed',
      data: {
        membershipId: deriveSeedId({
          kind: 'ministry-membership',
          parentIds: [changedIn.ministryId, changedVolunteerId],
        }),
        ministryId: changedIn.ministryId,
        ministryName: levelChange.ministry.name,
        ministryAccessLevel: 'leader',
      },
    },
    createdAt: noonBeforeAnchor({
      anchor,
      timeZone,
      days: levelChange.daysBeforeAnchor,
    }),
  });
}

interface RequireMinistryIdsInput {
  ministries: Map<string, SeededMinistryIds>;
  name: string;
}

function requireMinistryIds({
  ministries,
  name,
}: RequireMinistryIdsInput): SeededMinistryIds {
  const structure = ministries.get(name);
  if (!structure) {
    throw new Error(`Development blueprint names an unknown Ministry ${name}.`);
  }
  return structure;
}

/**
 * The scenario `db:reseed:dev` loads: the realistic Igreja Semente directory
 * and the small Igreja Colheita, joined by multi-Church Church Memberships.
 * Every id derives from the blueprint, so a reseed reproduces the same graph.
 */
export function createDevelopmentRecipe({
  anchor,
  objectStorage,
}: CreateDevelopmentRecipeInput): SeedRecipe<DevelopmentRecipeResult> {
  return {
    name: 'development',
    async load({ db }) {
      const blueprint = DEVELOPMENT_BLUEPRINT;
      // Hashed once and shared: hashing is deliberately slow.
      const passwordHash = await hashPassword(SEED_PERSONA_PASSWORD);
      const userIdByEmail = new Map<string, string>();

      const primary = await loadChurchDirectory({
        db,
        blueprint: blueprint.primary,
        passwordHash,
        userIdByEmail,
        objectStorage,
        anchor,
      });
      const { church: secondChurch } = await loadChurchDirectory({
        db,
        blueprint: blueprint.second,
        passwordHash,
        userIdByEmail,
        anchor,
      });
      const { church } = primary;

      const churchIdBySlug = new Map([
        [church.slug, church.id],
        [secondChurch.slug, secondChurch.id],
      ]);
      for (const group of blueprint.multiChurchMemberships) {
        const churchId = requireId({
          ids: churchIdBySlug,
          key: group.churchSlug,
          description: `Church ${group.churchSlug}`,
        });
        for (const email of group.emails) {
          await addPlainChurchMembership({
            db,
            churchId,
            userId: requireId({
              ids: userIdByEmail,
              key: email,
              description: `User ${email}`,
            }),
          });
        }
      }

      const seededGatherings = await loadGatherings({
        db,
        churchId: church.id,
        blueprint: blueprint.gatherings,
        ministries: primary.ministries,
        addresses: blueprint.primary.church.addresses ?? [],
      });
      const historicalCycle = await loadDevelopmentHistory({
        db,
        churchId: church.id,
        timeZone: blueprint.primary.church.timezone,
        anchor,
        directory: blueprint.primary,
        gatherings: blueprint.gatherings,
        seededGatherings,
        history: blueprint.history,
        ministries: primary.ministries,
        volunteerIdByEmail: primary.volunteerIdByEmail,
        userIdByEmail,
      });

      const swapBoardCycle = await loadDevelopmentSwapBoard({
        db,
        churchId: church.id,
        timeZone: blueprint.primary.church.timezone,
        anchor,
        directory: blueprint.primary,
        gatherings: blueprint.gatherings,
        seededGatherings,
        ministries: primary.ministries,
        volunteerIdByEmail: primary.volunteerIdByEmail,
        userIdByEmail,
      });

      await loadDevelopmentInbox({
        db,
        churchId: church.id,
        timeZone: blueprint.primary.church.timezone,
        anchor,
        directory: blueprint.primary,
        ministries: primary.ministries,
        userIdByEmail,
        volunteerIdByEmail: primary.volunteerIdByEmail,
        swapBoardCycle,
      });

      await loadMemberInbox({
        db,
        anchor,
        blueprint: blueprint.primary,
        church,
        ministries: primary.ministries,
        userIdByEmail,
      });

      await loadMinistryStates({
        context: { db, churchId: church.id, passwordHash, userIdByEmail },
        anchor,
        blueprint: blueprint.primary,
        states: blueprint.ministryStates,
        ministries: primary.ministries,
        volunteerIdByEmail: primary.volunteerIdByEmail,
      });

      const secondAdminId = await buildPersonUser({
        context: { db, churchId: church.id, passwordHash, userIdByEmail },
        person: blueprint.secondPrimaryAdmin,
      });
      await buildNewChurchMemberships({
        db,
        churchId: church.id,
        accessLevel: 'admin',
        memberships: [
          {
            userId: secondAdminId,
            id: deriveSeedId({
              kind: 'church-membership',
              parentIds: [church.id, secondAdminId],
            }),
          },
        ],
      });
      // No Church Membership at all: signs in to the no-Church screens.
      await buildPersonUser({
        context: { db, churchId: church.id, passwordHash, userIdByEmail },
        person: blueprint.withoutChurch,
      });

      for (const persona of blueprint.keyPersonas) {
        requireId({
          ids: userIdByEmail,
          key: persona.email,
          description: `key persona ${persona.email}`,
        });
      }

      await loadDevelopmentInvitations({
        db,
        anchor,
        directory: blueprint.primary,
        invitations: blueprint.invitations,
        church,
        ministries: primary.ministries,
        userIdByEmail,
      });

      return {
        anchor,
        church,
        secondChurch,
        keyPersonas: blueprint.keyPersonas,
        historicalCycle,
        swapBoardCycle,
        upcoming: {
          churchId: church.id,
          timeZone: blueprint.primary.church.timezone,
          anchor,
          directory: blueprint.primary,
          gatherings: blueprint.gatherings,
          seededGatherings,
          ministries: primary.ministries,
          volunteerIdByEmail: primary.volunteerIdByEmail,
          userIdByEmail,
          leadersOutsideSchedules: [blueprint.ministryStates.roleLessLeader],
          churchAdminMinistryNames: memberInboxDirectAdds({
            blueprint: blueprint.primary,
          }).map(({ ministry }) => ministry.name),
        },
      };
    },
  };
}
