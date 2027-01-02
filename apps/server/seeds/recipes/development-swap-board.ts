import { swapRequest } from '@church/db';
import {
  addCalendarDays,
  addCalendarMonths,
  addMilliseconds,
  compareInstants,
  type Instant,
  parseCalendarDay,
  toDate,
} from '@lunalabs/time';
import type { HistoryBlueprint } from '../blueprints/history';
import { deriveSeedId } from '../builders/derived-id';
import { buildNotification } from '../builders/notification';
import { buildCycle } from '../builders/scheduling';
import {
  type AssignmentWrite,
  askAvailabilityRound,
  assignmentIdOf,
  cycleNameOf,
  instantAt,
  type LoadDevelopmentHistoryInput,
  materializeEvent,
  type PlacementTarget,
  type PlannedShift,
  planEvents,
  type SeededHistoricalCycle,
  StaffingLedger,
  staffByRotation,
  writeStaffedSchedule,
} from './development-history';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';

const KIDS = 'Kids';
/** The Volunteer persona, whose own next Shift people and tests open. */
const VOLUNTEER_PERSONA = 'rafael.moura@igreja-semente.test';
/** The default undo window (UI: Desfazer) the seeded closes waited out. */
const UNDO_WINDOW_MS = 10_000;
const NO_HISTORY: HistoryBlueprint = {
  unavailability: [],
  resolvedOverlaps: [],
  crossMinistryService: [],
  shortfalls: [],
  unreadNotificationEmails: [],
};

export type LoadDevelopmentSwapBoardInput = Omit<
  LoadDevelopmentHistoryInput,
  'history'
>;

interface SeededSwapRequest {
  key: string;
  write: AssignmentWrite;
  note: string;
  raisedAt: Instant;
  looking?: { email: string; since: Instant };
  closed?: {
    status: 'kept' | 'covered';
    at: Instant;
    reply: string;
    /** A cover's replacement and its message to them. */
    replacement?: { write: AssignmentWrite; message: string };
  };
}

/**
 * Kids' Schedule for the month after the anchor's, published and staffed,
 * holding every Swap request state the leader's board shows (#1420): three
 * open requests (one marked "looking into it" by the second Kids leader, one
 * raised again after a kept one), one covered with a replacement, and the
 * alerts and answers they sent. Only Kids is materialized, so the anchor's
 * own month and the upcoming proposal stay as they were.
 */
export async function loadDevelopmentSwapBoard({
  db,
  churchId,
  timeZone,
  anchor,
  directory,
  gatherings,
  seededGatherings,
  ministries,
  volunteerIdByEmail,
  userIdByEmail,
}: LoadDevelopmentSwapBoardInput): Promise<SeededHistoricalCycle> {
  const kids = directory.ministries.find((ministry) => ministry.name === KIDS);
  if (!kids) throw new Error('Development blueprint has no Kids Ministry.');
  const [natalia, otavio] = kids.schedule
    .filter((group) => group.seat.ministryLeader)
    .flatMap((group) => group.people);
  if (!natalia || !otavio) {
    throw new Error('Kids needs two Ministry leaders for its Swap requests.');
  }
  const leaders = [natalia, otavio];
  const nameByEmail = new Map(
    kids.schedule.flatMap((group) =>
      group.people.map((person) => [person.email, person.name] as const),
    ),
  );
  const at = (days: number, time: string): Instant =>
    instantAt({ day: addCalendarDays({ day: anchor, days }), time, timeZone });

  const startDate = addCalendarMonths({
    day: parseCalendarDay({ value: `${anchor.slice(0, 7)}-01` }),
    months: 1,
  });
  const cycle: SeededHistoricalCycle = {
    id: deriveSeedId({ kind: 'cycle', parentIds: [churchId, startDate] }),
    startDate,
    endDate: addCalendarDays({
      day: addCalendarMonths({ day: startDate, months: 1 }),
      days: -1,
    }),
  };
  await buildCycle({
    db,
    churchId,
    id: cycle.id,
    name: cycleNameOf({ startDate }),
    startDate,
    endDate: cycle.endDate,
    state: 'open',
  });
  const shifts: PlannedShift[] = [];
  for (const plannedEvent of planEvents({
    window: cycle,
    timeZone,
    gatherings,
    seededGatherings,
  })) {
    const servedByKids = plannedEvent.eventTimeBlocks.some((block) =>
      block.servers.some((server) => server.ministryName === KIDS),
    );
    if (!servedByKids) continue;
    shifts.push(
      ...(await materializeEvent({
        db,
        churchId,
        cycleId: cycle.id,
        plannedEvent,
        ministries,
        ministryOrder: [KIDS],
        eventStatus: 'scheduled',
      })),
    );
  }

  // Kids' own seats only: a cross-Ministry seat would need its other side.
  const kidsOnly = { ...directory, ministries: [kids], crossMinistry: [] };
  const ledger = new StaffingLedger({
    directory: kidsOnly,
    ministryBlueprints: new Map([[KIDS, kids]]),
  });
  await askAvailabilityRound({
    db,
    churchId,
    cycle,
    directory: kidsOnly,
    history: NO_HISTORY,
    ministries,
    volunteerIdByEmail,
    shifts,
    ledger,
    confirmedAt: at(-6, '20:00'),
  });

  const assignedAt = at(-5, '10:00');
  const publishedAt = at(-4, '18:00');
  const coveredAt = at(-3, '11:00');
  const chronological = [...shifts].sort((left, right) =>
    compareInstants({ left: left.start, right: right.start }),
  );
  const auxiliarOf = (shift: PlannedShift | undefined): PlacementTarget => {
    const requirement = shift?.requirements.find(
      (candidate) =>
        candidate.roleName === 'Auxiliar' && candidate.sectorName === KIDS,
    );
    if (!shift || !requirement) {
      throw new Error('Kids has too few Shifts for its Swap requests.');
    }
    return { shift, requirement };
  };
  const isLeader = (email: string): boolean =>
    leaders.some((leader) => leader.email === email);

  // The cover, as the trail's reassignments: the requester's row deleted, the
  // replacement placed when the leader covered, before rotation fills the rest.
  const coveredTarget = auxiliarOf(chronological[3]);
  const [requester, replacement] = ledger
    .pool(coveredTarget)
    .filter((member) => !isLeader(member.email));
  if (!requester || !replacement) {
    throw new Error('Kids has too few Auxiliares to cover a Swap request.');
  }
  const coveredWrite = ledger.withdraw({
    target: coveredTarget,
    email: requester.email,
    outcome: 'reassigned',
    assignedAt,
  });
  const replacementWrite = ledger.place({
    target: coveredTarget,
    email: replacement.email,
    assignedAt: coveredAt,
  });
  // Rotation alone does not reach him in a month of four Sundays.
  ledger.place({
    target: auxiliarOf(chronological.at(-1)),
    email: VOLUNTEER_PERSONA,
    assignedAt,
  });
  staffByRotation({ ledger, shifts, history: NO_HISTORY, assignedAt });

  const servingOn = (index: number): AssignmentWrite => {
    const { requirement } = auxiliarOf(chronological[index]);
    const write = ledger.writes.find(
      (candidate) =>
        candidate.target.requirement.id === requirement.id &&
        candidate.outcome === 'pending' &&
        !isLeader(candidate.email),
    );
    if (!write) throw new Error('Kids left an Auxiliar post unstaffed.');
    return write;
  };

  await writeStaffedSchedule({
    db,
    churchId,
    timeZone,
    cycle,
    ledger,
    volunteerIdByEmail,
    userIdByEmail,
    publishedAt,
    readAt: () => at(-3, '08:00'),
    // A cover tells both people at once, so every baseline is current.
    told: {
      writes: ledger.writes.filter((write) => write.outcome === 'pending'),
      at: addMilliseconds({ instant: coveredAt, milliseconds: UNDO_WINDOW_MS }),
    },
  });

  const keptWrite = servingOn(1);
  const requests: SeededSwapRequest[] = [
    {
      key: 'covered',
      write: coveredWrite,
      note: 'Vou fazer uma cirurgia nessa semana e não vou conseguir servir.',
      raisedAt: at(-3, '09:00'),
      closed: {
        status: 'covered',
        at: coveredAt,
        reply: 'Melhoras! Já coloquei alguém no seu lugar.',
        replacement: {
          write: replacementWrite,
          message: 'Obrigada por cobrir esse domingo!',
        },
      },
    },
    {
      key: 'kept',
      write: keptWrite,
      note: 'Minha filha tem apresentação na escola nesse horário.',
      raisedAt: at(-3, '10:00'),
      closed: {
        status: 'kept',
        at: at(-2, '09:00'),
        reply: 'Conto com você nesse domingo, a sala precisa de você.',
      },
    },
    {
      key: 'looked-at',
      write: servingOn(0),
      note: 'Vou estar de plantão no hospital nesse domingo.',
      raisedAt: at(-2, '14:00'),
      looking: { email: otavio.email, since: at(-1, '08:30') },
    },
    {
      key: 'asked-again',
      write: keptWrite,
      note: 'A apresentação mudou de horário e não consigo mesmo.',
      raisedAt: at(-1, '19:00'),
    },
    {
      key: 'plain',
      write: servingOn(2),
      note: 'Vou viajar para visitar meus pais no interior.',
      raisedAt: at(-1, '21:00'),
    },
  ];

  const userIdOf = (email: string): UserId => {
    const id = userIdByEmail.get(email);
    if (!id) throw new Error(`Swap board names unknown person ${email}.`);
    return UserId.from(id);
  };
  const volunteerIdOf = (email: string): string => {
    const id = volunteerIdByEmail.get(email);
    if (!id) throw new Error(`Swap board names unknown Volunteer ${email}.`);
    return id;
  };
  const noticeIds = (parentIds: string[]) => ({
    id: deriveSeedId({ kind: 'notification', parentIds }),
    sourceOutboxId: deriveSeedId({ kind: 'notification-outbox', parentIds }),
  });

  for (const request of requests) {
    const { shift, requirement } = request.write.target;
    const id = deriveSeedId({
      kind: 'swap-request',
      parentIds: [cycle.id, request.key],
    });
    const { closed } = request;
    const undoEndsAt =
      closed &&
      addMilliseconds({ instant: closed.at, milliseconds: UNDO_WINDOW_MS });
    await db.insert(swapRequest).values({
      id,
      churchId,
      assignmentId: assignmentIdOf({
        write: request.write,
        volunteerIdByEmail,
      }),
      status: closed?.status ?? 'open',
      note: request.note,
      reply: closed?.reply,
      raisedBy: userIdOf(request.write.email),
      raisedAt: toDate({ instant: request.raisedAt }),
      closedBy: closed && userIdOf(natalia.email),
      closedAt: closed && toDate({ instant: closed.at }),
      lookingBy: request.looking && userIdOf(request.looking.email),
      lookingSince:
        request.looking && toDate({ instant: request.looking.since }),
      undoKey: closed && deriveSeedId({ kind: 'undo', parentIds: [id] }),
      undoEndsAt: undoEndsAt && toDate({ instant: undoEndsAt }),
      placedMessage: closed?.replacement?.message,
      replacementVolunteerId:
        closed?.replacement && volunteerIdOf(closed.replacement.write.email),
      replacementAssignmentId:
        closed?.replacement &&
        assignmentIdOf({ write: closed.replacement.write, volunteerIdByEmail }),
      shiftId: shift.id,
      roleId: requirement.roleId,
      sectorId: requirement.sectorId,
    });

    const shiftFacts = {
      eventTitle: shift.eventTitle,
      roleName: requirement.roleName,
      sectorName: requirement.sectorName,
      startsAt: shift.start,
      endsAt: shift.end,
    };
    const ministry = { ministryId: shift.ministryId, ministryName: KIDS };
    // Not held: raising has no undo. Read once a leader closed it.
    for (const leader of leaders) {
      const userId = userIdOf(leader.email);
      await buildNotification({
        db,
        userId,
        churchId,
        ...noticeIds(['swap_request', id, userId]),
        payload: {
          kind: 'swap_request',
          data: {
            swapRequestId: id,
            cycleId: cycle.id,
            ...ministry,
            churchTimezone: timeZone,
            volunteerName: nameByEmail.get(request.write.email) ?? '',
            shift: shiftFacts,
            note: request.note,
          },
        },
        named: { requester: userIdOf(request.write.email) },
        createdAt: request.raisedAt,
        readAt: closed?.at,
      });
    }
    if (!closed || !undoEndsAt) continue;

    // Held for the undo window, then told at once.
    const requesterId = userIdOf(request.write.email);
    await buildNotification({
      db,
      userId: requesterId,
      churchId,
      ...noticeIds([closed.status, id, requesterId]),
      payload:
        closed.status === 'kept'
          ? {
              kind: 'swap_request_answered',
              data: {
                assignmentId: assignmentIdOf({
                  write: request.write,
                  volunteerIdByEmail,
                }),
                ...ministry,
                leaderName: natalia.name,
                churchTimezone: timeZone,
                shift: shiftFacts,
                reply: closed.reply,
              },
            }
          : {
              kind: 'swap_request_covered',
              data: {
                swapRequestId: id,
                ...ministry,
                leaderName: natalia.name,
                churchTimezone: timeZone,
                shift: shiftFacts,
                message: closed.reply,
              },
            },
      named: { leader: userIdOf(natalia.email) },
      createdAt: undoEndsAt,
    });
    if (!closed.replacement) continue;
    const placedId = userIdOf(closed.replacement.write.email);
    await buildNotification({
      db,
      userId: placedId,
      churchId,
      ...noticeIds(['swap_request_placed', id, placedId]),
      payload: {
        kind: 'swap_request_placed',
        data: {
          assignmentId: assignmentIdOf({
            write: closed.replacement.write,
            volunteerIdByEmail,
          }),
          ...ministry,
          churchTimezone: timeZone,
          shift: shiftFacts,
          message: closed.replacement.message,
        },
      },
      named: { leader: userIdOf(natalia.email) },
      createdAt: undoEndsAt,
    });
  }

  return cycle;
}
