import { appConfig } from '@church/app-config';
import {
  assignment,
  availabilityCheck,
  event,
  ministryMembership,
  ministryMembershipRole,
  ministryParticipation,
  role,
  sector,
  shift,
  shiftRequirement,
  swapRequest,
  volunteer,
} from '@church/db';
import {
  addCalendarDays,
  addMilliseconds,
  type CalendarDay,
  fromDate,
  type Instant,
  toDate,
} from '@lunalabs/time';
import { and, asc, eq } from 'drizzle-orm';
import type {
  ChurchDirectoryBlueprint,
  MinistryBlueprint,
} from '../blueprints/directory/types';
import { deriveSeedId } from '../builders/derived-id';
import { buildChurchInvitation } from '../builders/invitation';
import { buildMinistryInvitation } from '../builders/ministry';
import { buildNotification } from '../builders/notification';
import { buildMinistryMembership } from '../builders/volunteer';
import type { SeedWriter } from '../recipe';
import type { SeededMinistryStructure } from './development-gatherings';
import {
  cycleNameOf,
  instantAt,
  type SeededHistoricalCycle,
} from './development-history';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { NotificationPayload } from '@/modules/core/domain/notification-kinds';
import type { NamedRoles } from '@/modules/core/domain/services/notifications/named-people.types';

const KIDS = 'Kids';
/** The second Ministry of the inbox: joined, then left again. */
const PARKING = 'Estacionamento';
const PARKING_ROLE = 'Orientador de Estacionamento';

export interface LoadDevelopmentInboxInput {
  db: SeedWriter;
  churchId: string;
  timeZone: string;
  anchor: CalendarDay;
  directory: ChurchDirectoryBlueprint;
  ministries: Map<string, SeededMinistryStructure>;
  userIdByEmail: Map<string, string>;
  volunteerIdByEmail: Map<string, string>;
  /** Kids' published Schedule with the Swap requests (the month after the anchor's). */
  swapBoardCycle: SeededHistoricalCycle;
}

interface ShiftFacts {
  eventTitle: string;
  roleName: string;
  sectorName: string;
  startsAt: Instant;
  endsAt: Instant;
}

interface OwnAssignment {
  id: string;
  eventId: string;
  shift: ShiftFacts;
}

interface InboxNotice {
  key: string;
  payload: NotificationPayload;
  named?: NamedRoles;
  /** Days before the anchor it arrived, at the given time. */
  daysBefore: number;
  time: string;
  /** Opened the next morning; absent leaves it unread. */
  read?: boolean;
}

function need<T>(value: T | undefined, description: string): T {
  if (value === undefined) {
    throw new Error(`Development inbox needs ${description}.`);
  }
  return value;
}

function leaderOf(ministry: MinistryBlueprint) {
  return need(
    ministry.schedule.find((group) => group.seat.ministryLeader)?.people[0],
    `a leader of ${ministry.name}`,
  );
}

/**
 * The first Kids leader's inbox holds every inbox kind (spec #1425), read and
 * unread, over several days and two Ministries, so the bell, Home and the
 * Notifications page can be tried at once. The swap board and the upcoming
 * step already leave her Swap request alerts, Schedule notices and her
 * ready-to-prepare; this adds the rest, each pointing at her own records:
 * the accepted Ministry Invitation she joined Kids through, a Parking
 * membership she was added to and removed from, her check and her two Shifts
 * on the swap board, and that board's covered Swap request.
 */
export async function loadDevelopmentInbox({
  db,
  churchId,
  timeZone,
  anchor,
  directory,
  ministries,
  userIdByEmail,
  volunteerIdByEmail,
  swapBoardCycle,
}: LoadDevelopmentInboxInput): Promise<void> {
  const kidsBlueprint = need(
    directory.ministries.find((ministry) => ministry.name === KIDS),
    'Kids',
  );
  const parkingBlueprint = need(
    directory.ministries.find((ministry) => ministry.name === PARKING),
    PARKING,
  );
  const persona = leaderOf(kidsBlueprint);
  const otherKidsLeader = need(
    kidsBlueprint.schedule
      .filter((group) => group.seat.ministryLeader)
      .flatMap((group) => group.people)[1],
    'a second Kids leader',
  );
  const userId = need(userIdByEmail.get(persona.email), persona.email);
  const volunteerId = need(
    volunteerIdByEmail.get(persona.email),
    `Volunteer ${persona.email}`,
  );
  const churchAdminId = need(
    userIdByEmail.get(directory.churchAdmin.email),
    directory.churchAdmin.email,
  );
  const userIdOf = (email: string): UserId =>
    UserId.from(need(userIdByEmail.get(email), email));
  const churchAdmin = UserId.from(churchAdminId);
  const parkingLeader = userIdOf(leaderOf(parkingBlueprint).email);
  const kidsLeader = userIdOf(otherKidsLeader.email);
  const kids = need(ministries.get(KIDS), 'Kids ids');
  const parking = need(ministries.get(PARKING), `${PARKING} ids`);
  const at = (daysBefore: number, time: string): Instant =>
    instantAt({
      day: addCalendarDays({ day: anchor, days: -daysBefore }),
      time,
      timeZone,
    });

  const [kidsMembership] = await db
    .select({ id: ministryMembership.id })
    .from(ministryMembership)
    .where(
      and(
        eq(ministryMembership.volunteerId, volunteerId),
        eq(ministryMembership.ministryId, kids.ministryId),
      ),
    );
  const kidsMembershipId = need(kidsMembership?.id, 'her Kids membership');
  const kidsRoles = await db
    .select({ id: role.id, name: role.name })
    .from(ministryMembershipRole)
    .innerJoin(role, eq(role.id, ministryMembershipRole.roleId))
    .where(eq(ministryMembershipRole.ministryMembershipId, kidsMembershipId))
    .orderBy(asc(role.name));

  // How she joined: a volunteer-level offer paired with its Church Invitation.
  const invitedAt = at(90, '12:00');
  const acceptedAt = at(89, '19:30');
  const churchInvitationId = deriveSeedId({
    kind: 'church-invitation',
    parentIds: [churchId, persona.email],
  });
  const expiresAt = toDate({
    instant: addMilliseconds({
      instant: invitedAt,
      milliseconds: appConfig.churchInvitation.ttlMs,
    }),
  });
  await buildChurchInvitation({
    db,
    id: churchInvitationId,
    churchId,
    email: persona.email,
    accessLevel: 'member',
    inviterId: churchAdminId,
    createdAt: toDate({ instant: invitedAt }),
    expiresAt,
    closure: {
      state: 'accepted',
      at: toDate({ instant: acceptedAt }),
      byId: userId,
    },
  });
  const ministryInvitation = await buildMinistryInvitation({
    db,
    churchId,
    ministryId: kids.ministryId,
    churchInvitationId,
    inviterId: churchAdminId,
    id: deriveSeedId({
      kind: 'ministry-invitation',
      parentIds: [churchId, persona.email, kids.ministryId],
    }),
    ministryAccessLevel: 'volunteer',
    status: 'accepted',
    roleIds: kidsRoles.map(({ id }) => id),
    createdAt: toDate({ instant: invitedAt }),
    expiresAt,
    acceptedAt: toDate({ instant: acceptedAt }),
  });

  // Added to Parking, then removed again: a second Ministry, ended.
  const removedAt = at(5, '16:00');
  const parkingMembership = await buildMinistryMembership({
    db,
    churchId,
    volunteerId,
    ministryId: parking.ministryId,
    id: deriveSeedId({
      kind: 'ministry-membership',
      parentIds: [parking.ministryId, volunteerId],
    }),
    ministryAccessLevel: 'volunteer',
    status: 'inactive',
    leftAt: removedAt,
    roleIds: [need(parking.roleIdByName.get(PARKING_ROLE), PARKING_ROLE)],
  });

  // Her check and her two Shifts on Kids' swap board.
  const [check] = await db
    .select({ id: availabilityCheck.id })
    .from(availabilityCheck)
    .where(
      and(
        eq(availabilityCheck.cycleId, swapBoardCycle.id),
        eq(availabilityCheck.ministryMembershipId, kidsMembershipId),
      ),
    );
  const checkId = need(check?.id, 'her check on the swap board');
  const assignments: OwnAssignment[] = (
    await db
      .select({
        id: assignment.id,
        eventId: event.id,
        eventTitle: event.title,
        roleName: role.name,
        sectorName: sector.name,
        startsAt: shift.startTime,
        endsAt: shift.endTime,
      })
      .from(assignment)
      .innerJoin(volunteer, eq(volunteer.id, assignment.volunteerId))
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, assignment.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .innerJoin(role, eq(role.id, assignment.roleId))
      .innerJoin(
        shiftRequirement,
        eq(shiftRequirement.id, assignment.shiftRequirementId),
      )
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .where(
        and(
          eq(assignment.volunteerId, volunteerId),
          eq(event.cycleId, swapBoardCycle.id),
        ),
      )
      .orderBy(asc(shift.startTime), asc(assignment.id))
  ).map((row) => ({
    id: row.id,
    eventId: row.eventId,
    shift: {
      eventTitle: row.eventTitle,
      roleName: row.roleName,
      sectorName: row.sectorName,
      startsAt: fromDate({ date: row.startsAt }),
      endsAt: fromDate({ date: row.endsAt }),
    },
  }));
  const first = need(assignments[0], 'a first Shift on the swap board');
  const second = need(assignments[1], 'a second Shift on the swap board');

  const [covered] = await db
    .select({ id: swapRequest.id })
    .from(swapRequest)
    .innerJoin(shift, eq(shift.id, swapRequest.shiftId))
    .innerJoin(
      ministryParticipation,
      eq(ministryParticipation.id, shift.participationId),
    )
    .innerJoin(event, eq(event.id, ministryParticipation.eventId))
    .where(
      and(
        eq(swapRequest.status, 'covered'),
        eq(event.cycleId, swapBoardCycle.id),
      ),
    );
  const coveredId = need(covered?.id, 'a covered Swap request');

  const cycleName = cycleNameOf({ startDate: swapBoardCycle.startDate });
  const kidsFacts = { ministryId: kids.ministryId, ministryName: KIDS };
  const availability = {
    checkId,
    cycleId: swapBoardCycle.id,
    ...kidsFacts,
    cycleName,
    cycleStartDate: swapBoardCycle.startDate,
    cycleEndDate: swapBoardCycle.endDate,
    shiftCount: assignments.length,
    answerBy: addCalendarDays({ day: anchor, days: -6 }),
  };
  const notices: InboxNotice[] = [
    {
      key: 'ministry_invitation',
      named: { inviter: churchAdmin },
      daysBefore: 90,
      time: '12:05',
      read: true,
      payload: {
        kind: 'ministry_invitation',
        data: {
          ministryInvitationId: ministryInvitation.id,
          ...kidsFacts,
          churchName: directory.church.name,
          churchLogoUrl: null,
          churchAccent: null,
          churchTimezone: timeZone,
          inviterName: directory.churchAdmin.name,
          ministryAccessLevel: 'volunteer',
          roleNames: kidsRoles.map(({ name }) => name),
          expiresAt: fromDate({ date: expiresAt }),
        },
      },
    },
    {
      key: 'ministry_added',
      named: { actor: parkingLeader },
      daysBefore: 12,
      time: '10:00',
      read: true,
      payload: {
        kind: 'ministry_added',
        data: {
          membershipId: parkingMembership.id,
          ministryId: parking.ministryId,
          ministryName: PARKING,
          actorName: leaderOf(parkingBlueprint).name,
          ministryAccessLevel: 'volunteer',
          roleNames: [PARKING_ROLE],
        },
      },
    },
    {
      key: 'availability_opened',
      daysBefore: 9,
      time: '09:00',
      read: true,
      payload: {
        kind: 'availability_opened',
        data: { ...availability, deadlinePassed: false },
      },
    },
    {
      key: 'availability_reminder',
      daysBefore: 7,
      time: '09:00',
      payload: {
        kind: 'availability_reminder',
        data: { ...availability, deadlinePassed: false },
      },
    },
    {
      key: 'schedule_updated',
      daysBefore: 3,
      time: '15:00',
      read: true,
      payload: {
        kind: 'schedule_updated',
        data: {
          cycleId: swapBoardCycle.id,
          cycleName,
          ...kidsFacts,
          churchTimezone: timeZone,
          changes: [{ kind: 'added', assignment: second.shift }],
        },
      },
    },
    {
      key: 'swap_request_covered',
      named: { leader: kidsLeader },
      daysBefore: 3,
      time: '11:05',
      payload: {
        kind: 'swap_request_covered',
        data: {
          swapRequestId: coveredId,
          ...kidsFacts,
          leaderName: otherKidsLeader.name,
          churchTimezone: timeZone,
          shift: first.shift,
          message: 'Tudo certo, já coloquei alguém no seu lugar.',
        },
      },
    },
    {
      key: 'ministry_removed',
      named: { actor: parkingLeader },
      daysBefore: 5,
      time: '16:00',
      payload: {
        kind: 'ministry_removed',
        data: {
          membershipId: parkingMembership.id,
          ministryId: parking.ministryId,
          ministryName: PARKING,
          actorName: leaderOf(parkingBlueprint).name,
          message: 'Obrigado pela ajuda! O Kids precisa mais de você agora.',
        },
      },
    },
    {
      key: 'swap_request_answered',
      named: { leader: kidsLeader },
      daysBefore: 2,
      time: '09:10',
      read: true,
      payload: {
        kind: 'swap_request_answered',
        data: {
          assignmentId: first.id,
          ...kidsFacts,
          leaderName: otherKidsLeader.name,
          churchTimezone: timeZone,
          shift: first.shift,
          reply: 'Fica com esse domingo, conto com você.',
        },
      },
    },
    {
      key: 'swap_request_placed',
      named: { leader: kidsLeader },
      daysBefore: 1,
      time: '18:00',
      payload: {
        kind: 'swap_request_placed',
        data: {
          assignmentId: second.id,
          ...kidsFacts,
          churchTimezone: timeZone,
          shift: second.shift,
          message: 'Obrigada por cobrir esse domingo!',
        },
      },
    },
    {
      key: 'event_changed',
      named: { admin: churchAdmin },
      daysBefore: 1,
      time: '11:00',
      read: true,
      payload: {
        kind: 'event_changed',
        data: {
          cycleId: swapBoardCycle.id,
          cycleName,
          eventId: first.eventId,
          eventTitle: first.shift.eventTitle,
          adminName: directory.churchAdmin.name,
          churchTimezone: timeZone,
          ministries: [{ id: kids.ministryId, name: KIDS }],
          change: {
            kind: 'add',
            start: first.shift.startsAt,
            end: first.shift.endsAt,
          },
        },
      },
    },
    {
      key: 'event_cancelled',
      daysBefore: 0,
      time: '08:00',
      payload: {
        kind: 'event_cancelled',
        data: {
          cycleId: swapBoardCycle.id,
          eventId: second.eventId,
          eventTitle: second.shift.eventTitle,
          start: second.shift.startsAt,
          churchTimezone: timeZone,
          shifts: [{ ...second.shift, ...kidsFacts }],
        },
      },
    },
  ];

  for (const notice of notices) {
    const parentIds = [churchId, userId, notice.key];
    const createdAt = at(notice.daysBefore, notice.time);
    await buildNotification({
      db,
      userId,
      churchId,
      id: deriveSeedId({ kind: 'notification', parentIds }),
      sourceOutboxId: deriveSeedId({ kind: 'notification-outbox', parentIds }),
      payload: notice.payload,
      named: notice.named,
      createdAt,
      readAt: notice.read
        ? at(Math.max(notice.daysBefore - 1, 0), '07:30')
        : undefined,
    });
  }
}
