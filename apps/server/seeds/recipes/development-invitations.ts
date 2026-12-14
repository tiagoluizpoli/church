import { appConfig } from '@church/app-config';
import {
  addCalendarDays,
  addMilliseconds,
  type CalendarDay,
  type Instant,
  parseTimeOfDay,
  toDate,
  toInstant,
} from '@lunalabs/time';
import type {
  ChurchDirectoryBlueprint,
  MinistryBlueprint,
} from '../blueprints/directory/types';
import type {
  InvitationOutcome,
  InvitationSender,
  InvitationsBlueprint,
} from '../blueprints/invitations';
import { deriveSeedId } from '../builders/derived-id';
import {
  buildChurchInvitation,
  buildSentInvitationEmail,
  closureColumns,
  type SeededInvitationClosure,
  seededInvitationStatus,
} from '../builders/invitation';
import { buildMinistryInvitation } from '../builders/ministry';
import type { SeededChurchSummary, SeedWriter } from '../recipe';
import type { SeededMinistryStructure } from './development-gatherings';

export interface LoadDevelopmentInvitationsInput {
  db: SeedWriter;
  anchor: CalendarDay;
  directory: ChurchDirectoryBlueprint;
  invitations: InvitationsBlueprint;
  church: SeededChurchSummary;
  ministries: Map<string, SeededMinistryStructure>;
  userIdByEmail: Map<string, string>;
}

interface LookupInput {
  ids: Map<string, string>;
  key: string;
}

function lookup({ ids, key }: LookupInput): string {
  const id = ids.get(key);
  if (!id) {
    throw new Error(`Development invitations name an unknown ${key}.`);
  }
  return id;
}

interface FindMinistryInput {
  directory: ChurchDirectoryBlueprint;
  name: string;
}

function findMinistry({
  directory,
  name,
}: FindMinistryInput): MinistryBlueprint {
  const ministry = directory.ministries.find((entry) => entry.name === name);
  if (!ministry) {
    throw new Error(
      `Development invitations name an unknown Ministry ${name}.`,
    );
  }
  return ministry;
}

interface SenderEmailInput {
  directory: ChurchDirectoryBlueprint;
  ministry: MinistryBlueprint;
  sentBy: InvitationSender;
}

/** The ChurchAdmin, or the Ministry's first leader. */
function senderEmail({
  directory,
  ministry,
  sentBy,
}: SenderEmailInput): string {
  if (sentBy === 'church-admin') return directory.churchAdmin.email;
  const leader = ministry.schedule.find((group) => group.seat.ministryLeader)
    ?.people[0];
  if (!leader) {
    throw new Error(`Development Ministry ${ministry.name} has no leader.`);
  }
  return leader.email;
}

interface ClosureInput {
  outcome: InvitationOutcome;
  /** Noon of the day `daysAfterSent` days after the offer went out. */
  closedOn: (daysAfterSent: number) => Instant;
  churchAdminId: string;
}

function closureOf({
  outcome,
  closedOn,
  churchAdminId,
}: ClosureInput): SeededInvitationClosure | undefined {
  if (outcome.state === 'open') return undefined;
  const at = toDate({ instant: closedOn(outcome.daysAfterSent) });
  return outcome.state === 'revoked'
    ? { state: 'revoked', at, byId: churchAdminId }
    : { state: 'declined', at };
}

/**
 * Igreja Semente's invitations to new addresses, as minting, a revoke and a
 * public decline leave them: each Ministry Invitation paired with a Church
 * Invitation of its own (ADR-0019), both halves sharing the Church
 * Invitation's lifetime, plus one standalone admin Church Invitation. Each
 * offer's email went out a minute after it was sent.
 */
export async function loadDevelopmentInvitations({
  db,
  anchor,
  directory,
  invitations,
  church,
  ministries,
  userIdByEmail,
}: LoadDevelopmentInvitationsInput): Promise<void> {
  const noon = parseTimeOfDay({ value: '12:00' });
  const sentOn = (days: number) =>
    toInstant({
      day: addCalendarDays({ day: anchor, days }),
      time: noon,
      timeZone: directory.church.timezone,
    });
  const expiryOf = (sentAt: Instant) =>
    toDate({
      instant: addMilliseconds({
        instant: sentAt,
        milliseconds: appConfig.churchInvitation.ttlMs,
      }),
    });
  const churchAdminId = lookup({
    ids: userIdByEmail,
    key: directory.churchAdmin.email,
  });

  for (const offer of invitations.ministry) {
    const ministry = findMinistry({ directory, name: offer.ministry });
    const structure = ministries.get(offer.ministry);
    if (!structure) {
      throw new Error(`Ministry ${offer.ministry} was not seeded.`);
    }
    const sentAt = sentOn(offer.sentOn);
    const createdAt = toDate({ instant: sentAt });
    const expiresAt = expiryOf(sentAt);
    const inviterId = lookup({
      ids: userIdByEmail,
      key: senderEmail({ directory, ministry, sentBy: offer.sentBy }),
    });
    const closure = closureOf({
      outcome: offer.outcome,
      closedOn: (days) => sentOn(offer.sentOn + days),
      churchAdminId,
    });
    const churchInvitationId = deriveSeedId({
      kind: 'church-invitation',
      parentIds: [church.id, offer.email],
    });
    await buildChurchInvitation({
      db,
      id: churchInvitationId,
      churchId: church.id,
      email: offer.email,
      accessLevel: 'member',
      inviterId,
      createdAt,
      expiresAt,
      closure,
    });
    const ministryInvitation = await buildMinistryInvitation({
      db,
      churchId: church.id,
      ministryId: structure.ministryId,
      churchInvitationId,
      inviterId,
      id: deriveSeedId({
        kind: 'ministry-invitation',
        parentIds: [church.id, offer.email, structure.ministryId],
      }),
      ministryAccessLevel: offer.level,
      status: seededInvitationStatus({ closure }),
      roleIds: offer.roles.map((name) =>
        lookup({ ids: structure.roleIdByName, key: name }),
      ),
      createdAt,
      expiresAt,
      ...closureColumns({ closure }),
    });
    await buildSentInvitationEmail({
      db,
      churchId: church.id,
      churchInvitationId,
      ministryInvitationId: ministryInvitation.id,
      queuedAt: sentAt,
    });
  }

  for (const offer of invitations.admin) {
    const sentAt = sentOn(offer.sentOn);
    const churchInvitationId = deriveSeedId({
      kind: 'church-invitation',
      parentIds: [church.id, offer.email],
    });
    await buildChurchInvitation({
      db,
      id: churchInvitationId,
      churchId: church.id,
      email: offer.email,
      accessLevel: 'admin',
      inviterId: churchAdminId,
      createdAt: toDate({ instant: sentAt }),
      expiresAt: expiryOf(sentAt),
    });
    await buildSentInvitationEmail({
      db,
      churchId: church.id,
      churchInvitationId,
      queuedAt: sentAt,
    });
  }
}
