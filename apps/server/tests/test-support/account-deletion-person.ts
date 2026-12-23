import { randomUUID } from 'node:crypto';
import {
  assignment,
  assignmentAudit,
  assignmentProposalApplication,
  churchAddress,
  invitation as churchInvitation,
  churchModule,
  identityAudit,
  invitationVerificationCode,
  ministryMembership,
  notification,
  outboxMessage,
  ownershipTransfer,
  scheduleLastTold,
  securityLog,
  swapRequest,
  termsAcceptance,
  termsVersion,
  verification,
  volunteer,
  volunteerTransfer,
} from '@church/db';
import { parseCalendarDay, parseInstant } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import { emailTemplates } from '@/main/di/email-templates';
import type { MinistryRemovedEmail } from '@/modules/core/domain/contracts/infrastructure/email-sender';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import {
  buildChurch,
  buildChurchContactGroups,
  buildChurchContacts,
  buildChurchMembership,
} from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildChurchInvitation } from '@/seeds/builders/invitation';
import {
  buildMinistry,
  buildMinistryInvitation,
  buildRole,
  buildSector,
  buildTeam,
} from '@/seeds/builders/ministry';
import {
  buildAssignedShift,
  buildAssignment,
  buildAssignmentAudit,
  buildCycle,
  buildEvent,
  buildMinistryParticipation,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildAvailabilityCheck,
  buildUnavailableShift,
} from '@/seeds/builders/unavailable-shift';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  seedAccount,
  seedSocialAccount,
} from '@/tests/test-support/account-deletion-app';

/** Test 2's clock: mid-Cycle, between the past and the future Event. */
export const DELETION_NOW = parseInstant({ value: '2026-11-15T12:00:00Z' });

const instant = (value: string) => parseInstant({ value });
const date = (value: string) => new Date(value);

/** Found nowhere else in the database, so a search for one finds only this person. */
export interface DeletablePerson {
  userId: string;
  name: string;
  email: string;
  churchId: string;
  formerChurchId: string;
  /** Searched for after the deletion: the person's name, email and IDs. */
  markers: ReadonlyMap<string, string>;
  /**
   * The markers plus IDs of rows that are the person's own and go with them,
   * to tie a filled column to the person before the deletion.
   */
  ownRowMarkers: readonly string[];
}

/**
 * Quirina, an Admin of Igreja Alfa who leads its Ministry, moved there from
 * Igreja Beta, and touched every table that knows a person: as herself, as
 * the actor of someone else's change and as its subject (test 2, spec #1545).
 * Otília owns both Churches; Vicente serves beside Quirina.
 */
export async function seedDeletablePerson(): Promise<DeletablePerson> {
  const userId = randomUUID();
  const name = 'Quirina Zelthorpe';
  const email = 'quirina.zelthorpe@deletion.test';
  const ownerId = randomUUID();
  const otherId = randomUUID();
  const churchId = randomUUID();
  const formerChurchId = randomUUID();
  const memberId = randomUUID();
  const volunteerId = randomUUID();
  const formerVolunteerId = randomUUID();
  const membershipId = randomUUID();
  const formerMembershipId = randomUUID();
  // Added to Louvor directly and undone: the membership is gone, its ID stays in both logs.
  const undoneMembershipId = randomUUID();
  const undoneAddCorrelationId = randomUUID();

  await seedAccount({ id: userId, name, email });
  await seedSocialAccount({ userId, marker: userId });
  await buildUser({
    db,
    id: ownerId,
    name: 'Otília Prado',
    email: 'otilia.prado@owner.test',
  });
  await buildUser({
    db,
    id: otherId,
    name: 'Vicente Lago',
    email: 'vicente.lago@other.test',
  });

  for (const [id, churchName, slug] of [
    [churchId, 'Igreja Alfa', 'igreja-alfa'],
    [formerChurchId, 'Igreja Beta', 'igreja-beta'],
  ] as const) {
    await buildChurch({ db, id, name: churchName, slug, timezone: 'UTC' });
    // Built as an admin, a Church's first one is its Owner.
    await buildChurchMembership({
      db,
      churchId: id,
      userId: ownerId,
      accessLevel: 'admin',
    });
  }
  await buildChurchMembership({
    db,
    churchId,
    userId,
    accessLevel: 'admin',
    id: memberId,
  });
  await buildChurchMembership({
    db,
    churchId,
    userId: otherId,
    accessLevel: 'member',
  });

  // Text with no link to a Person stays, even when it names them (W4).
  const groupIds = await buildChurchContactGroups({
    db,
    churchId,
    names: ['Secretaria'],
  });
  await buildChurchContacts({
    db,
    churchId,
    groupIds,
    contacts: [
      {
        kind: 'email',
        phoneType: null,
        value: email,
        description: name,
        isWhatsApp: false,
        isPublic: true,
        group: 'Secretaria',
      },
    ],
  });
  await db.insert(churchAddress).values({
    churchId,
    label: `Casa de ${name}`,
    street: 'Rua das Flores',
    number: '10',
    complement: `Aos cuidados de ${name}`,
    bairro: 'Centro',
    city: 'Curitiba',
    uf: 'PR',
    isMain: true,
    position: 0,
  });

  // Igreja Beta: the profile and membership she left behind.
  const formerMinistry = await buildMinistry({
    db,
    churchId: formerChurchId,
    name: 'Recepção',
  });
  await buildVolunteer({
    db,
    churchId: formerChurchId,
    userId,
    id: formerVolunteerId,
    leftAt: instant('2026-10-01T12:00:00Z'),
  });
  await buildMinistryMembership({
    db,
    churchId: formerChurchId,
    volunteerId: formerVolunteerId,
    ministryId: formerMinistry.id,
    id: formerMembershipId,
    ministryAccessLevel: 'volunteer',
    status: 'inactive',
    leftAt: instant('2026-10-01T12:00:00Z'),
    roleIds: [],
  });

  // Igreja Alfa: she leads its Ministry beside Vicente.
  const ministry = await buildMinistry({ db, churchId, name: 'Louvor' });
  const inMinistry = { db, churchId, ministryId: ministry.id };
  const role = await buildRole({ ...inMinistry, name: 'Voz' });
  const otherRole = await buildRole({ ...inMinistry, name: 'Teclado' });
  const sector = await buildSector({ ...inMinistry, name: 'Palco' });
  const team = await buildTeam({ ...inMinistry, name: 'Coral' });
  await buildVolunteer({ db, churchId, userId, id: volunteerId });
  await buildMinistryMembership({
    ...inMinistry,
    volunteerId,
    id: membershipId,
    ministryAccessLevel: 'leader',
    roleIds: [role.id],
    teams: [{ teamId: team.id, accessLevel: 'member' }],
  });
  const otherVolunteer = await buildVolunteer({
    db,
    churchId,
    userId: otherId,
  });
  const otherMembership = await buildMinistryMembership({
    ...inMinistry,
    volunteerId: otherVolunteer.id,
    ministryAccessLevel: 'volunteer',
    roleIds: [otherRole.id],
  });
  await db
    .update(ministryMembership)
    .set({ undoActorId: userId })
    .where(eq(ministryMembership.id, otherMembership.id));
  await db
    .update(volunteer)
    .set({
      successorVolunteerId: volunteerId,
      notes: `Notes about ${name}`,
    })
    .where(eq(volunteer.id, formerVolunteerId));

  // Invitations: sent to her, sent by her, and closed by her.
  const ministryInvitationToHer = await buildMinistryInvitation({
    ...inMinistry,
    inviteeUserId: userId,
    inviterId: ownerId,
    status: 'accepted',
    acceptedAt: date('2026-10-01T12:00:00Z'),
    expiresAt: date('2026-10-08T12:00:00Z'),
  });
  await buildMinistryInvitation({
    ...inMinistry,
    inviteeUserId: otherId,
    inviterId: userId,
    status: 'canceled',
    canceledAt: date('2026-11-02T12:00:00Z'),
    canceledById: userId,
    cancelReason: 'manual',
    expiresAt: date('2026-11-09T12:00:00Z'),
  });
  const pendingToHer = randomUUID();
  await buildChurchInvitation({
    db,
    id: pendingToHer,
    churchId: formerChurchId,
    email,
    accessLevel: 'member',
    inviterId: ownerId,
    createdAt: date('2026-11-10T12:00:00Z'),
    expiresAt: date('2026-11-24T12:00:00Z'),
  });
  await buildChurchInvitation({
    db,
    id: randomUUID(),
    churchId,
    email,
    accessLevel: 'admin',
    inviterId: ownerId,
    createdAt: date('2026-09-20T12:00:00Z'),
    expiresAt: date('2026-10-04T12:00:00Z'),
    closure: {
      state: 'accepted',
      at: date('2026-09-21T12:00:00Z'),
      byId: userId,
    },
  });
  const declined = randomUUID();
  await buildChurchInvitation({
    db,
    id: declined,
    churchId: formerChurchId,
    email: email.toUpperCase(),
    accessLevel: 'member',
    inviterId: ownerId,
    createdAt: date('2026-08-01T12:00:00Z'),
    expiresAt: date('2026-08-15T12:00:00Z'),
    closure: { state: 'declined', at: date('2026-08-02T12:00:00Z') },
  });
  await db
    .update(churchInvitation)
    .set({ declinedById: userId })
    .where(eq(churchInvitation.id, declined));
  await buildChurchInvitation({
    db,
    id: randomUUID(),
    churchId,
    email: 'someone.else@other.test',
    accessLevel: 'member',
    inviterId: userId,
    createdAt: date('2026-11-01T12:00:00Z'),
    expiresAt: date('2026-11-15T12:00:00Z'),
    closure: {
      state: 'revoked',
      at: date('2026-11-03T12:00:00Z'),
      byId: userId,
    },
  });
  // Chained to the Church Invitation: linked to her only through it.
  const chained = await buildMinistryInvitation({
    db,
    churchId: formerChurchId,
    ministryId: formerMinistry.id,
    churchInvitationId: pendingToHer,
    inviterId: ownerId,
    status: 'pending',
    expiresAt: date('2026-11-24T12:00:00Z'),
  });
  await db.insert(invitationVerificationCode).values({
    churchInvitationId: pendingToHer,
    codeHash: 'hash',
    expiresAt: date('2026-11-24T12:00:00Z'),
    lastSentAt: date('2026-11-10T12:00:00Z'),
    redemptionOutcome: { email, outcome: { userId } },
  });
  await db.insert(volunteerTransfer).values({
    userId,
    sourceChurchId: formerChurchId,
    destinationChurchId: churchId,
    sourceVolunteerId: formerVolunteerId,
    destinationVolunteerId: volunteerId,
    ministryInvitationId: ministryInvitationToHer.id,
    withdrawnAssignmentCount: 0,
    endedMembershipCount: 1,
    confirmedAt: date('2026-10-01T12:00:00Z'),
    correlationId: `transfer-${userId}`,
  });

  // The logs: as actor, as subject, and her IDs in the details.
  const undoneAdd = {
    churchMembershipId: memberId,
    ministryMembershipId: undoneMembershipId,
    ministryId: ministry.id,
  };
  await db.insert(identityAudit).values([
    {
      churchId,
      actorId: userId,
      subjectId: otherId,
      action: 'ministry_access_changed',
      reason: `${name} asked to stay a volunteer`,
      details: {
        churchMembershipId: randomUUID(),
        ministryMembershipId: otherMembership.id,
        ministryId: ministry.id,
        beforeAccessLevel: 'volunteer',
        afterAccessLevel: 'volunteer',
      },
      correlationId: randomUUID(),
    },
    {
      churchId,
      actorId: ownerId,
      subjectId: userId,
      action: 'ministry_membership_added',
      details: {
        churchMembershipId: memberId,
        ministryMembershipId: membershipId,
        ministryId: ministry.id,
        accessLevel: 'leader',
        roleIds: [role.id],
        createdVolunteerProfile: true,
        reopenedAvailabilityChecks: [
          {
            checkId: randomUUID(),
            fromMinistryMembershipId: formerMembershipId,
          },
        ],
      },
      correlationId: randomUUID(),
    },
    {
      churchId,
      actorId: ownerId,
      subjectId: userId,
      action: 'ministry_membership_added',
      details: {
        ...undoneAdd,
        accessLevel: 'volunteer',
        roleIds: [],
        createdVolunteerProfile: false,
      },
      correlationId: undoneAddCorrelationId,
    },
    {
      churchId,
      actorId: ownerId,
      subjectId: userId,
      action: 'ministry_membership_add_undone',
      details: { ...undoneAdd, removedVolunteerProfile: false },
      correlationId: undoneAddCorrelationId,
    },
  ]);
  await db.insert(securityLog).values({
    churchId,
    actorId: userId,
    event: 'identity_mismatch',
    correlationId: randomUUID(),
  });

  // Permissions, Modules and Billing.
  await db.insert(ownershipTransfer).values([
    {
      churchId: formerChurchId,
      requestedById: userId,
      receiverId: ownerId,
      requestedAt: date('2026-06-01T12:00:00Z'),
      effectiveAt: date('2026-06-08T12:00:00Z'),
      completedAt: date('2026-06-08T12:00:00Z'),
    },
    {
      churchId,
      requestedById: ownerId,
      receiverId: userId,
      requestedAt: date('2026-11-14T12:00:00Z'),
      effectiveAt: date('2026-11-21T12:00:00Z'),
    },
  ]);
  await db
    .update(churchModule)
    .set({
      offRequestedAt: date('2026-11-14T12:00:00Z'),
      offAppliesNotBefore: date('2026-11-16T12:00:00Z'),
      offLatestAt: date('2026-12-14T12:00:00Z'),
      offRequestedById: userId,
    })
    .where(
      and(
        eq(churchModule.churchId, formerChurchId),
        eq(churchModule.module, 'scheduling'),
      ),
    );
  await db
    .insert(termsVersion)
    .values({
      version: 'deletion-test',
      announcedAt: date('2026-01-01T00:00:00Z'),
      effectiveFrom: date('2026-01-01T00:00:00Z'),
    })
    .onConflictDoNothing();
  await db.insert(termsAcceptance).values({
    churchId,
    version: 'deletion-test',
    acceptedById: userId,
    acceptedAt: date('2026-11-01T12:00:00Z'),
  });

  // Scheduling: a past and a future Assignment, her availability, swaps.
  const cycle = await buildCycle({
    db,
    churchId,
    name: 'Novembro',
    startDate: parseCalendarDay({ value: '2026-11-01' }),
    endDate: parseCalendarDay({ value: '2026-11-30' }),
    state: 'open',
  });
  const scheduleOn = async (day: string) => {
    const start = instant(`2026-11-${day}T09:00:00Z`);
    const end = instant(`2026-11-${day}T11:00:00Z`);
    const event = await buildEvent({
      db,
      churchId,
      cycleId: cycle.id,
      title: `Culto ${day}`,
      start,
      end,
      status: 'scheduled',
    });
    const participation = await buildMinistryParticipation({
      ...inMinistry,
      eventId: event.id,
      state: 'published',
      eventTimeBlockIds: [],
    });
    const assigned = await buildAssignedShift({
      db,
      churchId,
      eventId: event.id,
      participationId: participation.id,
      volunteerId,
      roleId: role.id,
      start,
      end,
      status: 'pending',
    });
    return { participation, ...assigned };
  };
  await scheduleOn('08');
  const future = await scheduleOn('22');
  const otherRequirement = await buildShiftRequirement({
    db,
    churchId,
    participationId: future.participation.id,
    shiftId: future.shift.id,
    roleId: otherRole.id,
    sectorId: sector.id,
    peopleNeeded: 1,
  });
  const otherAssignment = await buildAssignment({
    db,
    churchId,
    participationId: future.participation.id,
    shiftId: future.shift.id,
    volunteerId: otherVolunteer.id,
    roleId: otherRole.id,
    shiftRequirementId: otherRequirement.id,
    status: 'pending',
    assignedBy: userId,
  });
  await buildAssignmentAudit({
    db,
    churchId,
    assignmentId: otherAssignment.id,
    actorId: userId,
    action: 'created',
    occurredAt: instant('2026-11-10T12:00:00Z'),
  });
  // Reasons typed by whoever changed the Assignment stay with it (W4).
  const coveringFor = `Covering for ${name}`;
  await db
    .update(assignment)
    .set({ reason: coveringFor })
    .where(eq(assignment.id, otherAssignment.id));
  await db
    .update(assignmentAudit)
    .set({ reason: coveringFor })
    .where(eq(assignmentAudit.assignmentId, otherAssignment.id));
  await db.insert(assignmentProposalApplication).values({
    churchId,
    applicationKey: randomUUID(),
    cycleId: cycle.id,
    ministryId: ministry.id,
    reviewToken: 'review-token',
    additions: [
      { volunteerId, shiftId: future.shift.id },
      { volunteerId: otherVolunteer.id, shiftId: future.shift.id },
    ],
    appliedBy: userId,
    appliedAt: date('2026-11-10T12:00:00Z'),
  });
  const check = await buildAvailabilityCheck({
    db,
    churchId,
    cycleId: cycle.id,
    ministryMembershipId: membershipId,
    state: 'confirmed',
  });
  await buildUnavailableShift({
    db,
    churchId,
    availabilityCheckId: check.id,
    shiftId: future.shift.id,
  });
  await db.insert(scheduleLastTold).values({
    churchId,
    ministryId: ministry.id,
    cycleId: cycle.id,
    volunteerId,
    assignments: [{ assignmentId: future.assignment.id }],
  });
  await db.insert(swapRequest).values([
    {
      churchId,
      assignmentId: future.assignment.id,
      status: 'open',
      note: `${name} has a family visit`,
      raisedBy: userId,
    },
    {
      churchId,
      assignmentId: otherAssignment.id,
      status: 'covered',
      note: 'Vicente is away',
      raisedBy: otherId,
      closedBy: userId,
      closedAt: date('2026-11-12T12:00:00Z'),
      lookingBy: userId,
      lookingSince: date('2026-11-11T12:00:00Z'),
      replacementVolunteerId: volunteerId,
      coverRestore: { volunteerId, userId },
      reply: `${name} covers it`,
      placedMessage: `${name} placed you here`,
    },
  ]);

  // What waits for her: an email, an invitation email, a Notification.
  const outboxId = randomUUID();
  await db.insert(outboxMessage).values([
    {
      id: outboxId,
      churchId,
      kind: 'notification',
      payload: { to: { userId }, kind: 'swap.covered' },
      scheduledFor: date('2026-11-15T12:00:00Z'),
      correlationId: randomUUID(),
      emailRequest: { to: email, name },
    },
    {
      churchId: formerChurchId,
      kind: 'invitation.chained',
      payload: {
        ministryInvitationId: chained.id,
        churchInvitationId: pendingToHer,
      },
      scheduledFor: date('2026-11-10T12:00:00Z'),
      correlationId: randomUUID(),
      emailRequest: { to: email },
    },
    {
      churchId: formerChurchId,
      kind: 'invitation.church-bootstrap',
      payload: { churchInvitationId: pendingToHer },
      scheduledFor: date('2026-11-10T12:00:00Z'),
      correlationId: randomUUID(),
      emailRequest: { to: email },
    },
  ]);
  await db.insert(notification).values({
    userId,
    churchId,
    kind: 'swap.covered',
    data: { volunteerName: name },
    sourceOutboxId: outboxId,
  });
  // Vicente's messages that name her (W2, #1777): one sent, with its stored
  // email and his Notification, and one waiting with its email prepared.
  const namesHer = [
    { userId, names: ['actorName'], words: ['message'], ids: ['actorId'] },
  ];
  const message = `${name} thanks you for serving`;
  const removedFacts = {
    membershipId: otherMembership.id,
    ministryId: ministry.id,
    ministryName: 'Louvor',
    actorName: name,
    message,
    churchName: 'Igreja Alfa',
    churchLogoUrl: null,
    churchAccent: null,
    actionUrl: 'http://localhost/app',
  };
  const removedEmail: MinistryRemovedEmail = {
    kind: 'ministry.removed',
    to: 'vicente.lago@other.test',
    recipientFirstName: 'Vicente',
    churchName: removedFacts.churchName,
    churchLogoUrl: null,
    churchAccent: null,
    ministryName: removedFacts.ministryName,
    actorName: name,
    message,
    actionUrl: removedFacts.actionUrl,
  };
  const storedEmail = new CaptureEmailSender({
    appName: 'Church',
    templates: emailTemplates,
  }).prepare({ payload: removedEmail, locale: 'pt-BR' });
  const sentToHimId = randomUUID();
  const waitingForHimId = randomUUID();
  for (const [id, status] of [
    [sentToHimId, 'sent'],
    [waitingForHimId, 'pending'],
  ] as const) {
    await db.insert(outboxMessage).values({
      id,
      churchId,
      kind: 'notification',
      status,
      payload: {
        to: { userId: otherId, churchId },
        kind: 'ministry_removed',
        data: {
          membershipId: otherMembership.id,
          ministryId: ministry.id,
          actorId: userId,
          message,
        },
        facts: removedFacts,
      },
      namedPeople: namesHer,
      scheduledFor: date('2026-11-14T12:00:00Z'),
      correlationId: randomUUID(),
      emailRequest: storedEmail,
      emailIdempotencyKey: `outbox-message/${id}`,
      emailFirstAttemptAt: date('2026-11-14T12:00:00Z'),
      ...(status === 'sent' && {
        emailDeliveredAt: date('2026-11-14T12:00:01Z'),
      }),
    });
  }
  await db.insert(notification).values({
    userId: otherId,
    churchId,
    kind: 'ministry_removed',
    data: removedFacts,
    namedPeople: namesHer,
    sourceOutboxId: sentToHimId,
  });
  await db.insert(verification).values({
    id: randomUUID(),
    identifier: `reset-password:${randomUUID()}`,
    value: userId,
    expiresAt: date('2026-11-16T12:00:00Z'),
  });

  return {
    userId,
    name,
    email,
    churchId,
    formerChurchId,
    markers: new Map([
      [name, 'name'],
      [email, 'email'],
      [userId, 'user id'],
      [memberId, 'Church Membership id'],
      [volunteerId, 'Volunteer id'],
      [formerVolunteerId, 'former Volunteer id'],
      [membershipId, 'Ministry Membership id'],
      [formerMembershipId, 'former Ministry Membership id'],
      [undoneMembershipId, 'undone Ministry Membership id'],
    ]),
    ownRowMarkers: [
      name,
      email,
      userId,
      memberId,
      volunteerId,
      formerVolunteerId,
      membershipId,
      formerMembershipId,
      check.id,
    ],
  };
}
