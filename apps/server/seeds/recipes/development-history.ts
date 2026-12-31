import {
  availabilityAsk,
  event,
  eventTimeBlock,
  scheduleLastTold,
} from '@church/db';
import {
  addCalendarDays,
  addCalendarMonths,
  addMinutes,
  type CalendarDay,
  compareInstants,
  enumerateCalendarDays,
  fromDate,
  type Instant,
  parseInstant,
  parseTimeOfDay,
  toDate,
  today,
  toInstant,
  weekdayIndex,
} from '@lunalabs/time';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type {
  ChurchDirectoryBlueprint,
  MinistryBlueprint,
} from '../blueprints/directory/types';
import { losingGatheringBlocks } from '../blueprints/gathering-precedence';
import type {
  GatheringBlockKey,
  GatheringsBlueprint,
  StaffingNeed,
} from '../blueprints/gatherings';
import type {
  GatheringRef,
  HistoryBlueprint,
  ServicePost,
} from '../blueprints/history';
import type { RoleLessLeaderBlueprint } from '../blueprints/ministry-states';
import { deriveSeedId } from '../builders/derived-id';
import {
  buildNotifications,
  type NotificationSeed,
} from '../builders/notification';
import {
  type AssignmentStatus,
  buildAssignmentAudits,
  buildAssignments,
  buildCycle,
  buildEvent,
  buildEventTimeBlockMove,
  buildEventTimeBlocks,
  buildMinistryParticipations,
  buildShiftRequirements,
  buildShifts,
  type EventStatus,
  type EventTimeBlockSeed,
  type MinistryParticipationSeed,
  type ParticipationState,
  type ShiftRequirementSeed,
  type ShiftSeed,
} from '../builders/scheduling';
import {
  buildConfirmedAvailabilityCheck,
  buildConfirmedAvailabilityChecks,
  buildUnavailableShifts,
  type ConfirmedAvailabilityCheckSeed,
  type UnavailableShiftSeed,
} from '../builders/unavailable-shift';
import { historicalCycleWindow } from '../development/history-window';
import type { SeedWriter } from '../recipe';
import {
  requireMinistry,
  resolveStaffingNeed,
  type SeededGatherings,
  type SeededMinistryStructure,
} from './development-gatherings';
import { recurrenceNamesDay } from '@/modules/core/domain/recurrence';

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

/** When the leaders confirmed availability and assigned, before the month. */
const AVAILABILITY_CONFIRMED_DAYS_BEFORE = 10;
const ASSIGNED_DAYS_BEFORE = 5;
/** When every participation was published, the day after assign. */
const PUBLISHED_DAYS_BEFORE = 4;
/** When a replacement or reassignment was made, before its gathering. */
const REPLACED_DAYS_BEFORE_GATHERING = 2;

export interface SeededHistoricalCycle {
  id: string;
  startDate: CalendarDay;
  endDate: CalendarDay;
}

export interface LoadDevelopmentHistoryInput {
  db: SeedWriter;
  churchId: string;
  timeZone: string;
  anchor: CalendarDay;
  directory: ChurchDirectoryBlueprint;
  gatherings: GatheringsBlueprint;
  seededGatherings: SeededGatherings;
  history: HistoryBlueprint;
  ministries: Map<string, SeededMinistryStructure>;
  volunteerIdByEmail: Map<string, string>;
  userIdByEmail: Map<string, string>;
}

export interface PlannedRequirement {
  id: string;
  roleName: string;
  sectorName: string;
  roleId: string;
  sectorId: string;
  required: number;
}

export interface PlannedShift {
  id: string;
  participationId: string;
  ministryId: string;
  ministryName: string;
  eventId: string;
  eventTitle: string;
  eventStart: Instant;
  eventEnd: Instant;
  /** `${block}#${week}` for a regular gathering, the title for a dynamic one. */
  gatheringKey: string;
  day: CalendarDay;
  start: Instant;
  end: Instant;
  requirements: PlannedRequirement[];
}

interface PlannedServer {
  ministryName: string;
  needs: readonly StaffingNeed[];
}

interface PlannedEventTimeBlock {
  key: string;
  /** How the history blueprint names this event time block's gathering. */
  gatheringKey: string;
  blockId?: string;
  label: string;
  isPublic?: boolean;
  place?: string;
  placeAddressId?: string;
  start: Instant;
  end: Instant;
  servers: PlannedServer[];
}

interface PlannedEvent {
  key: string;
  title: string;
  day: CalendarDay;
  start: Instant;
  /** Which matching weekday of the month this day is, 1-based. */
  week: number;
  sourceTemplateId?: string;
  eventTimeBlocks: PlannedEventTimeBlock[];
}

interface GatheringKeyInput {
  block: GatheringBlockKey;
  week: number;
}

function gatheringKeyOf({ block, week }: GatheringKeyInput): string {
  return `${block}#${week}`;
}

interface DayTimeInput {
  day: CalendarDay;
  time: string;
  timeZone: string;
}

export function instantAt({ day, time, timeZone }: DayTimeInput): Instant {
  return toInstant({ day, time: parseTimeOfDay({ value: time }), timeZone });
}

interface PlanEventsInput {
  window: SeededHistoricalCycle;
  timeZone: string;
  gatherings: GatheringsBlueprint;
  seededGatherings: SeededGatherings;
}

/** Every Event the cycle holds, in the order a calendar shows them. */
export function planEvents({
  window,
  timeZone,
  gatherings,
  seededGatherings,
}: PlanEventsInput): PlannedEvent[] {
  const days = enumerateCalendarDays({
    start: window.startDate,
    end: window.endDate,
  });
  const seenByWeekday = new Map<number, number>();
  const events: PlannedEvent[] = [];

  for (const day of days) {
    const weekday = weekdayIndex({ day });
    const week = (seenByWeekday.get(weekday) ?? 0) + 1;
    seenByWeekday.set(weekday, week);

    for (const template of gatherings.templates) {
      if (!recurrenceNamesDay({ recurrence: template.recurrence, day })) {
        continue;
      }
      // As the cycle's generation does: a loser's blocks overlapping a winner's are never made.
      const losing = losingGatheringBlocks({
        gatherings,
        templateName: template.name,
        day,
      });
      const eventTimeBlocks = template.blocks
        .filter((block) => !losing.has(block.key))
        .map((block) => {
          const seededBlock = seededGatherings.blocks.find(
            (candidate) => candidate.key === block.key,
          );
          if (!seededBlock) {
            throw new Error(`TemplateTimeBlock ${block.key} was not seeded.`);
          }
          return {
            key: block.key,
            gatheringKey: gatheringKeyOf({ block: block.key, week }),
            blockId: seededBlock.id,
            label: block.label,
            isPublic: block.isPublic,
            place: block.place,
            placeAddressId: seededBlock.placeAddressId,
            start: instantAt({ day, time: block.startTime, timeZone }),
            end: instantAt({ day, time: block.endTime, timeZone }),
            servers: gatherings.servingRules.flatMap((rule) => {
              const needs = rule.blocks[block.key];
              return needs === null
                ? []
                : [{ ministryName: rule.ministry.name, needs }];
            }),
          };
        });
      const [firstEventTimeBlock] = eventTimeBlocks;
      if (!firstEventTimeBlock) continue;
      events.push({
        key: template.name,
        title: template.name,
        day,
        start: firstEventTimeBlock.start,
        week,
        sourceTemplateId: seededGatherings.blocks.find(
          (block) => block.templateName === template.name,
        )?.templateId,
        eventTimeBlocks,
      });
    }

    for (const dynamicEvent of gatherings.dynamicEvents) {
      if (dynamicEvent.weekday !== weekday) continue;
      if (dynamicEvent.occurrence !== week) continue;
      const start = instantAt({
        day,
        time: dynamicEvent.startTime,
        timeZone,
      });
      events.push({
        key: dynamicEvent.title,
        title: dynamicEvent.title,
        day,
        start,
        week,
        eventTimeBlocks: [
          {
            key: dynamicEvent.title,
            gatheringKey: dynamicEvent.title,
            label: dynamicEvent.label,
            start,
            end: instantAt({ day, time: dynamicEvent.endTime, timeZone }),
            servers: dynamicEvent.participations.map((participation) => ({
              ministryName: participation.ministry.name,
              needs: participation.needs,
            })),
          },
        ],
      });
    }
  }

  return events.sort((left, right) =>
    compareInstants({ left: left.start, right: right.start }),
  );
}

interface MaterializeEventInput {
  /** Defaults to a published slice of a past Event: the opened history. */
  participationState?: ParticipationState;
  eventStatus?: EventStatus;
  db: SeedWriter;
  churchId: string;
  cycleId: string;
  plannedEvent: PlannedEvent;
  ministries: Map<string, SeededMinistryStructure>;
  ministryOrder: readonly string[];
}

/**
 * One Event as the cycle's generation and its leaders left it: a EventTimeBlock
 * per block, one published MinistryParticipation per serving Ministry with a
 * whole-event-time-block Shift for each event time block it serves, and that Shift's requirements.
 */
export async function materializeEvent({
  db,
  churchId,
  cycleId,
  plannedEvent,
  ministries,
  ministryOrder,
  participationState = 'published',
  eventStatus = 'past',
}: MaterializeEventInput): Promise<PlannedShift[]> {
  const [firstEventTimeBlock] = plannedEvent.eventTimeBlocks;
  const lastEventTimeBlock = plannedEvent.eventTimeBlocks.at(-1);
  if (!firstEventTimeBlock || !lastEventTimeBlock) return [];

  const eventId = deriveSeedId({
    kind: 'event',
    parentIds: [cycleId, plannedEvent.key, plannedEvent.day],
  });
  await buildEvent({
    db,
    churchId,
    cycleId: cycleId,
    id: eventId,
    title: plannedEvent.title,
    start: firstEventTimeBlock.start,
    end: lastEventTimeBlock.end,
    status: eventStatus,
    sourceTemplateId: plannedEvent.sourceTemplateId,
  });

  // Planned first, then a statement per table rather than per row.
  const eventTimeBlockIdByKey = new Map<string, string>();
  const blockSeeds: EventTimeBlockSeed[] = [];
  for (const eventTimeBlock of plannedEvent.eventTimeBlocks) {
    const eventTimeBlockId = deriveSeedId({
      kind: 'event-time-block',
      parentIds: [eventId, eventTimeBlock.key],
    });
    blockSeeds.push({
      eventId,
      id: eventTimeBlockId,
      start: eventTimeBlock.start,
      end: eventTimeBlock.end,
      label: eventTimeBlock.label,
      isPublic: eventTimeBlock.isPublic,
      place: eventTimeBlock.place,
      placeAddressId: eventTimeBlock.placeAddressId,
      sourceTemplateTimeBlockId: eventTimeBlock.blockId,
    });
    eventTimeBlockIdByKey.set(eventTimeBlock.key, eventTimeBlockId);
  }

  const shifts: PlannedShift[] = [];
  const participationSeeds: MinistryParticipationSeed[] = [];
  const shiftSeeds: ShiftSeed[] = [];
  const requirementSeeds: ShiftRequirementSeed[] = [];
  for (const ministryName of ministryOrder) {
    const servedEventTimeBlocks = plannedEvent.eventTimeBlocks.flatMap(
      (eventTimeBlock) => {
        const server = eventTimeBlock.servers.find(
          (candidate) => candidate.ministryName === ministryName,
        );
        const eventTimeBlockId = eventTimeBlockIdByKey.get(eventTimeBlock.key);
        return server && eventTimeBlockId
          ? [{ eventTimeBlock, server, eventTimeBlockId }]
          : [];
      },
    );
    if (servedEventTimeBlocks.length === 0) continue;

    const ministry = requireMinistry({ ministries, name: ministryName });
    const participationId = deriveSeedId({
      kind: 'ministry-participation',
      parentIds: [eventId, ministry.ministryId],
    });
    participationSeeds.push({
      ministryId: ministry.ministryId,
      eventId,
      id: participationId,
      state: participationState,
      eventTimeBlockIds: servedEventTimeBlocks.map(
        ({ eventTimeBlockId }) => eventTimeBlockId,
      ),
    });

    for (const {
      eventTimeBlock,
      server,
      eventTimeBlockId,
    } of servedEventTimeBlocks) {
      const shiftId = deriveSeedId({
        kind: 'shift',
        parentIds: [participationId, eventTimeBlockId],
      });
      shiftSeeds.push({
        participationId,
        eventTimeBlockId,
        id: shiftId,
        start: eventTimeBlock.start,
        end: eventTimeBlock.end,
      });

      const requirements: PlannedRequirement[] = [];
      for (const need of server.needs) {
        const { roleId, sectorId } = resolveStaffingNeed({
          ministry,
          ministryName,
          need,
        });
        const requirementId = deriveSeedId({
          kind: 'shift-requirement',
          parentIds: [shiftId, roleId, sectorId],
        });
        requirementSeeds.push({
          participationId,
          shiftId,
          roleId,
          sectorId,
          id: requirementId,
          peopleNeeded: need.peopleNeeded,
          notes: need.notes,
        });
        requirements.push({
          id: requirementId,
          roleName: need.role,
          sectorName: need.sector,
          roleId,
          sectorId,
          required: need.peopleNeeded,
        });
      }

      shifts.push({
        id: shiftId,
        participationId,
        ministryId: ministry.ministryId,
        ministryName,
        eventId,
        eventTitle: plannedEvent.title,
        eventStart: firstEventTimeBlock.start,
        eventEnd: lastEventTimeBlock.end,
        gatheringKey: eventTimeBlock.gatheringKey,
        day: plannedEvent.day,
        start: eventTimeBlock.start,
        end: eventTimeBlock.end,
        requirements,
      });
    }
  }

  await buildEventTimeBlocks({ db, churchId, blocks: blockSeeds });
  await buildMinistryParticipations({
    db,
    churchId,
    participations: participationSeeds,
  });
  await buildShifts({ db, churchId, shifts: shiftSeeds });
  await buildShiftRequirements({
    db,
    churchId,
    requirements: requirementSeeds,
  });
  return shifts;
}

/** A person's place in one Ministry, as the schedule blueprint seats them. */
interface PoolMember {
  email: string;
  roles: ReadonlySet<string>;
}

interface MinistryPoolsInput {
  directory: ChurchDirectoryBlueprint;
  ministry: MinistryBlueprint;
}

/** Everyone seated in the Ministry, its own schedule before cross-Ministry seats. */
function ministryMembers({
  directory,
  ministry,
}: MinistryPoolsInput): PoolMember[] {
  const members: PoolMember[] = [];
  for (const group of ministry.schedule) {
    for (const person of group.people) {
      members.push({
        email: person.email,
        roles: new Set(group.seat.roles),
      });
    }
  }
  for (const group of directory.crossMinistry) {
    if (group.ministry.name !== ministry.name) continue;
    for (const email of group.emails) {
      members.push({
        email,
        roles: new Set(group.seat.roles),
      });
    }
  }
  return members;
}

interface TimeRange {
  start: Instant;
  end: Instant;
}

interface OverlapsInput {
  left: TimeRange;
  right: TimeRange;
}

function overlaps({ left, right }: OverlapsInput): boolean {
  return (
    compareInstants({ left: left.start, right: right.end }) < 0 &&
    compareInstants({ left: right.start, right: left.end }) < 0
  );
}

export interface PlacementTarget {
  shift: PlannedShift;
  requirement: PlannedRequirement;
}

/**
 * What became of an Assignment: still serving, or reassigned away (the
 * product deletes that row, so it is never written).
 */
type AssignmentOutcome = Extract<AssignmentStatus, 'pending'> | 'reassigned';

export interface AssignmentWrite {
  target: PlacementTarget;
  email: string;
  outcome: AssignmentOutcome;
  assignedAt: Instant;
  /** The leader who made it; every Assignment here is its Ministry leader's. */
  assignedByEmail: string;
  /** The row's reason: the override a reassignment carried. */
  reason?: string;
  /** The override reason, also written on its `created` audit. */
  createdReason?: string;
}

interface PlaceInput {
  target: PlacementTarget;
  email: string;
  assignedAt: Instant;
  createdReason?: string;
}

interface WithdrawInput {
  target: PlacementTarget;
  email: string;
  outcome: Exclude<AssignmentOutcome, 'pending'>;
  assignedAt: Instant;
  reason?: string;
}

interface StaffingLedgerInput {
  directory: ChurchDirectoryBlueprint;
  ministryBlueprints: ReadonlyMap<string, MinistryBlueprint>;
}

/**
 * Who serves where: refuses any placement the product would flag, so the
 * history never holds an unqualified, double-booked, unavailable or
 * over-filled Assignment.
 */
export class StaffingLedger {
  private readonly busy = new Map<string, TimeRange[]>();
  /** Unavailable shifts are per Shift, as the product's UNAVAILABLE check reads them. */
  private readonly unavailableShiftIds = new Map<string, Set<string>>();
  private readonly excludedByShift = new Map<string, Set<string>>();
  private readonly filled = new Map<string, number>();
  private readonly membersByMinistry = new Map<string, PoolMember[]>();
  private readonly leaderEmailByMinistry = new Map<string, string>();
  readonly writes: AssignmentWrite[] = [];

  constructor({ directory, ministryBlueprints }: StaffingLedgerInput) {
    for (const [name, ministry] of ministryBlueprints) {
      this.membersByMinistry.set(
        name,
        ministryMembers({ directory, ministry }),
      );
      this.leaderEmailByMinistry.set(name, leaderEmailOf({ ministry }));
    }
  }

  /** Who schedules the shift's Ministry. */
  leaderOf({ shift }: ShiftMomentInput): string {
    const leaderEmail = this.leaderEmailByMinistry.get(shift.ministryName);
    if (!leaderEmail) {
      throw new Error(`${shift.ministryName} has no Ministry leader.`);
    }
    return leaderEmail;
  }

  pool({ shift, requirement }: PlacementTarget): PoolMember[] {
    return (this.membersByMinistry.get(shift.ministryName) ?? []).filter(
      (member) => member.roles.has(requirement.roleName),
    );
  }

  filledCount({ requirement }: PlacementTarget): number {
    return this.filled.get(requirement.id) ?? 0;
  }

  markUnavailable({ email, shift }: MarkUnavailableInput): void {
    const marked = this.unavailableShiftIds.get(email) ?? new Set<string>();
    marked.add(shift.id);
    this.unavailableShiftIds.set(email, marked);
  }

  exclude({ email, shift }: ExcludeInput): void {
    const excluded = this.excludedByShift.get(shift.id) ?? new Set<string>();
    excluded.add(email);
    this.excludedByShift.set(shift.id, excluded);
  }

  /** Why `email` cannot take the target, or `undefined` when they can. */
  refusal({ target, email }: RefusalInput): string | undefined {
    const { shift, requirement } = target;
    if (!this.pool(target).some((member) => member.email === email)) {
      return `is not qualified as ${requirement.roleName}`;
    }
    if (this.excludedByShift.get(shift.id)?.has(email)) {
      return 'was already withdrawn';
    }
    const range = { start: shift.start, end: shift.end };
    if (
      (this.busy.get(email) ?? []).some((other) =>
        overlaps({ left: other, right: range }),
      )
    ) {
      return 'is already serving then';
    }
    if (this.unavailableShiftIds.get(email)?.has(shift.id)) {
      return 'marked themselves unavailable';
    }
    if (this.filledCount(target) >= requirement.required) {
      return 'would over-fill the requirement';
    }
    return undefined;
  }

  /** An active Assignment; a blueprint placement the product would flag fails the load. */
  place({
    target,
    email,
    assignedAt,
    createdReason,
  }: PlaceInput): AssignmentWrite {
    const refused = this.refusal({ target, email });
    if (refused) {
      throw new Error(
        `History blueprint places ${email} at ${target.shift.ministryName} ${target.shift.gatheringKey}, but they ${refused}.`,
      );
    }
    this.busy.set(email, [
      ...(this.busy.get(email) ?? []),
      { start: target.shift.start, end: target.shift.end },
    ]);
    this.filled.set(target.requirement.id, this.filledCount(target) + 1);
    const write: AssignmentWrite = {
      target,
      email,
      outcome: 'pending',
      assignedAt,
      assignedByEmail: this.leaderOf({ shift: target.shift }),
      reason: createdReason,
      createdReason,
    };
    this.writes.push(write);
    return write;
  }

  /** An Assignment its leader reassigned away. */
  withdraw({
    target,
    email,
    outcome,
    assignedAt,
    reason,
  }: WithdrawInput): AssignmentWrite {
    this.exclude({ email, shift: target.shift });
    const write: AssignmentWrite = {
      target,
      email,
      outcome,
      assignedAt,
      assignedByEmail: this.leaderOf({ shift: target.shift }),
      reason,
    };
    this.writes.push(write);
    return write;
  }
}

interface MarkUnavailableInput {
  email: string;
  shift: PlannedShift;
}

interface ExcludeInput {
  email: string;
  shift: PlannedShift;
}

interface RefusalInput {
  target: PlacementTarget;
  email: string;
}

interface FindTargetInput {
  shifts: readonly PlannedShift[];
  post: ServicePost;
}

function findTarget({ shifts, post }: FindTargetInput): PlacementTarget {
  const shift = findShift({
    shifts,
    ministryName: post.ministry.name,
    gathering: post.gathering,
  });
  const requirement = shift.requirements.find(
    (candidate) =>
      candidate.roleName === post.role && candidate.sectorName === post.sector,
  );
  if (!requirement) {
    throw new Error(
      `History blueprint names a ${post.role} post ${post.ministry.name} does not staff at ${shift.gatheringKey}.`,
    );
  }
  return { shift, requirement };
}

interface FindShiftInput {
  shifts: readonly PlannedShift[];
  ministryName: string;
  gathering: GatheringRef;
}

function findShift({
  shifts,
  ministryName,
  gathering,
}: FindShiftInput): PlannedShift {
  const gatheringKey = gatheringKeyOf(gathering);
  const shift = shifts.find(
    (candidate) =>
      candidate.ministryName === ministryName &&
      candidate.gatheringKey === gatheringKey,
  );
  if (!shift) {
    throw new Error(
      `History blueprint names ${gatheringKey}, which ${ministryName} does not serve.`,
    );
  }
  return shift;
}

interface CycleNameInput {
  startDate: CalendarDay;
}

export function cycleNameOf({ startDate }: CycleNameInput): string {
  const month = MONTH_NAMES[Number(startDate.slice(5, 7)) - 1];
  return `${month} ${startDate.slice(0, 4)}`;
}

interface LeaderOfInput {
  ministry: MinistryBlueprint;
}

function leaderEmailOf({ ministry }: LeaderOfInput): string {
  const leader = ministry.schedule.find((group) => group.seat.ministryLeader)
    ?.people[0];
  if (!leader) {
    throw new Error(`${ministry.name} has no Ministry leader to schedule it.`);
  }
  return leader.email;
}

interface AuditPlan {
  assignment: AssignmentWrite;
  actorEmail: string;
  action: 'updated';
  reason?: string;
  occurredAt: Instant;
}

interface RequireKnownInput {
  ids: Map<string, string>;
  key: string;
}

function requireKnown({ ids, key }: RequireKnownInput): string {
  const id = ids.get(key);
  if (!id) {
    throw new Error(`History blueprint names unknown person ${key}.`);
  }
  return id;
}

interface MarkShiftInput {
  email: string;
  ministryName: string;
  shift: PlannedShift;
}

interface ServiceKeyInput {
  email: string;
  shift: PlannedShift;
}

function serviceKeyOf({ email, shift }: ServiceKeyInput): string {
  return `${email}|${shift.ministryName}|${shift.gatheringKey}`;
}

interface ScriptedServiceKeysInput {
  history: HistoryBlueprint;
}

/** Every `email|ministry|gathering` the trail has someone serve. */
function scriptedServiceKeys({
  history,
}: ScriptedServiceKeysInput): Set<string> {
  const served = [
    ...history.crossMinistryService.flatMap((incident) =>
      incident.posts.map((servicePost) => ({
        email: incident.email,
        servicePost,
      })),
    ),
    ...history.resolvedOverlaps.flatMap((incident) => [
      { email: incident.email, servicePost: incident.kept },
      { email: incident.replacementEmail, servicePost: incident.withdrawn },
    ]),
  ];
  return new Set(
    served.map(
      ({ email, servicePost }) =>
        `${email}|${servicePost.ministry.name}|${gatheringKeyOf(servicePost.gathering)}`,
    ),
  );
}

interface WeekOfInput {
  day: CalendarDay;
}

/** Which matching weekday of its month the day is, 1-based. */
function weekOf({ day }: WeekOfInput): number {
  return Math.floor((Number(day.slice(8, 10)) - 1) / 7) + 1;
}

interface AskAvailabilityRoundInput {
  db: SeedWriter;
  churchId: string;
  cycle: SeededHistoricalCycle;
  directory: ChurchDirectoryBlueprint;
  history: HistoryBlueprint;
  ministries: Map<string, SeededMinistryStructure>;
  volunteerIdByEmail: Map<string, string>;
  shifts: readonly PlannedShift[];
  ledger: StaffingLedger;
  confirmedAt: Instant;
}

/**
 * Availability was requested for every Ministry Membership and every check
 * answered; only the blueprint's people left unavailable shifts.
 */
export async function askAvailabilityRound({
  db,
  churchId,
  cycle,
  directory,
  history,
  ministries,
  volunteerIdByEmail,
  shifts,
  ledger,
  confirmedAt,
}: AskAvailabilityRoundInput): Promise<void> {
  const checkIdByMembership = new Map<string, string>();
  const checks: ConfirmedAvailabilityCheckSeed[] = [];
  for (const ministryBlueprint of directory.ministries) {
    const ministry = requireMinistry({
      ministries,
      name: ministryBlueprint.name,
    });
    for (const member of ministryMembers({
      directory,
      ministry: ministryBlueprint,
    })) {
      const volunteerId = requireKnown({
        ids: volunteerIdByEmail,
        key: member.email,
      });
      const membershipId = deriveSeedId({
        kind: 'ministry-membership',
        parentIds: [ministry.ministryId, volunteerId],
      });
      const checkId = deriveSeedId({
        kind: 'availability-check',
        parentIds: [cycle.id, membershipId],
      });
      checks.push({ ministryMembershipId: membershipId, id: checkId });
      checkIdByMembership.set(
        `${ministryBlueprint.name}|${member.email}`,
        checkId,
      );
    }
  }

  await buildConfirmedAvailabilityChecks({
    db,
    churchId,
    cycleId: cycle.id,
    confirmedAt,
    checks,
  });

  // Collected, then written in one statement once every mark is known.
  const marks: UnavailableShiftSeed[] = [];
  const markUnavailable = ({
    email,
    ministryName,
    shift,
  }: MarkShiftInput): void => {
    const checkId = requireKnown({
      ids: checkIdByMembership,
      key: `${ministryName}|${email}`,
    });
    marks.push({
      availabilityCheckId: checkId,
      shiftId: shift.id,
      id: deriveSeedId({
        kind: 'availability',
        parentIds: [checkId, shift.id],
      }),
    });
    ledger.markUnavailable({ email, shift });
  };

  for (const incident of history.unavailability) {
    for (const gathering of incident.gatherings) {
      markUnavailable({
        email: incident.email,
        ministryName: incident.ministry.name,
        shift: findShift({
          shifts,
          ministryName: incident.ministry.name,
          gathering,
        }),
      });
    }
  }

  // the former confirmation operation refuses, with the overlap flag off, while two
  // unmarked Shifts of different Ministries intersect, so every cross-Ministry
  // Volunteer marked one side of each overlapping pair: the side they do not
  // serve, or else their second Ministry on odd weeks and their first on even.
  const scripted = scriptedServiceKeys({ history });
  for (const group of directory.crossMinistry) {
    for (const email of group.emails) {
      const primary = directory.ministries.find((ministryBlueprint) =>
        ministryBlueprint.schedule.some((scheduleGroup) =>
          scheduleGroup.people.some((person) => person.email === email),
        ),
      );
      if (!primary) {
        throw new Error(`Cross-Ministry seat names unknown person ${email}.`);
      }
      const secondaryName = group.ministry.name;
      for (const first of shifts) {
        if (first.ministryName !== primary.name) continue;
        for (const second of shifts) {
          if (second.ministryName !== secondaryName) continue;
          if (!overlaps({ left: first, right: second })) continue;
          const servesFirst = scripted.has(
            serviceKeyOf({ email, shift: first }),
          );
          const servesSecond = scripted.has(
            serviceKeyOf({ email, shift: second }),
          );
          if (servesFirst && servesSecond) {
            throw new Error(
              `History blueprint has ${email} serve two Ministries at ${first.gatheringKey}.`,
            );
          }
          const marksSecond =
            servesFirst ||
            (!servesSecond && weekOf({ day: first.day }) % 2 === 1);
          markUnavailable({
            email,
            ministryName: marksSecond ? secondaryName : primary.name,
            shift: marksSecond ? second : first,
          });
        }
      }
    }
  }
  await buildUnavailableShifts({ db, churchId, marks });
}

type ShiftMoment = (input: ShiftMomentInput) => Instant;

interface ApplyHistoryTrailInput {
  ledger: StaffingLedger;
  shifts: readonly PlannedShift[];
  history: HistoryBlueprint;
  assignedAt: Instant;
  replacedAt: ShiftMoment;
}

/** The audits a trail step wrote beyond the routine ones. */
interface TrailRecords {
  audits: AuditPlan[];
}

/**
 * The blueprint's trail placed before rotation: cross-Ministry service, the
 * overlap a leader resolved by reassignment, each as the product records it.
 */
function applyHistoryTrail({
  ledger,
  shifts,
  history,
  assignedAt,
  replacedAt,
}: ApplyHistoryTrailInput): TrailRecords {
  const records: TrailRecords = { audits: [] };
  for (const incident of history.crossMinistryService) {
    for (const servicePost of incident.posts) {
      ledger.place({
        target: findTarget({ shifts, post: servicePost }),
        email: incident.email,
        assignedAt,
      });
    }
  }

  // reassignParticipationAssignment: a new Assignment carrying the override
  // reason (`created` and `updated` audits), the old row deleted, and both
  // Volunteers notified about the new Assignment.
  for (const incident of history.resolvedOverlaps) {
    ledger.place({
      target: findTarget({ shifts, post: incident.kept }),
      email: incident.email,
      assignedAt,
    });
    const target = findTarget({ shifts, post: incident.withdrawn });
    ledger.withdraw({
      target,
      email: incident.email,
      outcome: 'reassigned',
      assignedAt,
    });
    const reassignedAt = replacedAt({ shift: target.shift });
    const replacement = ledger.place({
      target,
      email: incident.replacementEmail,
      assignedAt: reassignedAt,
      createdReason: incident.reason,
    });
    records.audits.push({
      assignment: replacement,
      actorEmail: replacement.assignedByEmail,
      action: 'updated',
      reason: incident.reason,
      occurredAt: reassignedAt,
    });
  }

  return records;
}

interface StaffByRotationInput {
  ledger: StaffingLedger;
  shifts: readonly PlannedShift[];
  history: HistoryBlueprint;
  assignedAt: Instant;
}

/**
 * Everyone the trail did not place, by rotation: each post's qualified
 * people take turns, skipping whoever the ledger refuses, and leaving open
 * only the declared shortfalls.
 */
export function staffByRotation({
  ledger,
  shifts,
  history,
  assignedAt,
}: StaffByRotationInput): void {
  const missingByRequirement = new Map<string, number>();
  for (const shortfall of history.shortfalls) {
    const { requirement } = findTarget({ shifts, post: shortfall.post });
    missingByRequirement.set(requirement.id, shortfall.missing);
  }

  const cursorByPool = new Map<string, number>();
  const chronological = [...shifts].sort((left, right) =>
    compareInstants({ left: left.start, right: right.start }),
  );
  for (const shift of chronological) {
    for (const requirement of shift.requirements) {
      const target = { shift, requirement };
      const pool = ledger.pool(target);
      const poolKey = `${shift.ministryName}|${requirement.roleName}|${requirement.sectorName}`;
      let cursor = cursorByPool.get(poolKey) ?? 0;
      let open =
        requirement.required -
        (missingByRequirement.get(requirement.id) ?? 0) -
        ledger.filledCount(target);
      for (let tried = 0; open > 0 && tried < pool.length; tried += 1) {
        const member = pool[cursor % pool.length];
        cursor += 1;
        if (!member || ledger.refusal({ target, email: member.email })) {
          continue;
        }
        ledger.place({ target, email: member.email, assignedAt });
        open -= 1;
      }
      if (open > 0) {
        throw new Error(
          `Not enough qualified people to staff ${shift.ministryName} ${requirement.roleName} at ${shift.gatheringKey}.`,
        );
      }
      cursorByPool.set(poolKey, cursor);
    }
  }
}

/**
 * The previous complete calendar month as an opened historical Cycle:
 * every gathering materialized, every Ministry's slice published, mostly
 * fully staffed by rotation, plus the blueprint's trail of unavailability,
 * replacements and cross-Ministry service. Nothing reaches the
 * anchor's month, so current and future planning stays empty.
 */
export async function loadDevelopmentHistory({
  db,
  churchId,
  timeZone,
  anchor,
  directory,
  gatherings,
  seededGatherings,
  history,
  ministries,
  volunteerIdByEmail,
  userIdByEmail,
}: LoadDevelopmentHistoryInput): Promise<SeededHistoricalCycle> {
  const window = historicalCycleWindow({ anchor });
  const cycle: SeededHistoricalCycle = {
    id: deriveSeedId({
      kind: 'cycle',
      parentIds: [churchId, window.startDate],
    }),
    ...window,
  };
  await buildCycle({
    db,
    churchId,
    id: cycle.id,
    name: cycleNameOf({ startDate: cycle.startDate }),
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    state: 'open',
  });

  const ministryOrder = [
    ...new Set([
      ...gatherings.servingRules.map((rule) => rule.ministry.name),
      ...gatherings.dynamicEvents.flatMap((dynamicEvent) =>
        dynamicEvent.participations.map(
          (participation) => participation.ministry.name,
        ),
      ),
    ]),
  ];
  const shifts: PlannedShift[] = [];
  for (const plannedEvent of planEvents({
    window: cycle,
    timeZone,
    gatherings,
    seededGatherings,
  })) {
    shifts.push(
      ...(await materializeEvent({
        db,
        churchId,
        cycleId: cycle.id,
        plannedEvent,
        ministries,
        ministryOrder,
      })),
    );
  }

  const at = ({ day, time }: DayTimeAtInput): Instant =>
    instantAt({ day, time, timeZone });
  const assignedAt = at({
    day: addCalendarDays({ day: cycle.startDate, days: -ASSIGNED_DAYS_BEFORE }),
    time: '10:00',
  });
  const publishedAt = at({
    day: addCalendarDays({
      day: cycle.startDate,
      days: -PUBLISHED_DAYS_BEFORE,
    }),
    time: '18:00',
  });
  /** People open a notification the morning after it arrives. */
  const readAfter = ({ instant }: InstantInput): Instant =>
    at({
      day: addCalendarDays({ day: today({ instant, timeZone }), days: 1 }),
      time: '08:00',
    });
  const replacedAt = ({ shift }: ShiftMomentInput): Instant =>
    at({
      day: addCalendarDays({
        day: shift.day,
        days: -REPLACED_DAYS_BEFORE_GATHERING,
      }),
      time: '10:00',
    });

  const ministryBlueprints = new Map(
    directory.ministries.map((ministry) => [ministry.name, ministry]),
  );
  const ledger = new StaffingLedger({ directory, ministryBlueprints });

  await askAvailabilityRound({
    db,
    churchId,
    cycle,
    directory,
    history,
    ministries,
    volunteerIdByEmail,
    shifts,
    ledger,
    confirmedAt: at({
      day: addCalendarDays({
        day: cycle.startDate,
        days: -AVAILABILITY_CONFIRMED_DAYS_BEFORE,
      }),
      time: '20:00',
    }),
  });

  const trail = applyHistoryTrail({
    ledger,
    shifts,
    history,
    assignedAt,
    replacedAt,
  });
  staffByRotation({ ledger, shifts, history, assignedAt });

  await writeStaffedSchedule({
    db,
    churchId,
    timeZone,
    cycle,
    ledger,
    volunteerIdByEmail,
    userIdByEmail,
    publishedAt,
    readAt: ({ email }) =>
      history.unreadNotificationEmails.includes(email)
        ? undefined
        : readAfter({ instant: publishedAt }),
    told: {
      writes: ledger.writes.filter(
        (write) =>
          compareInstants({ left: write.assignedAt, right: publishedAt }) <= 0,
      ),
      at: parseInstant({ value: `${cycle.startDate}T00:00:00.000Z` }),
    },
  });
  await buildAssignmentAudits({
    db,
    churchId,
    audits: trail.audits.map((audit) => {
      const assignmentId = assignmentIdOf({
        write: audit.assignment,
        volunteerIdByEmail,
      });
      return {
        assignmentId,
        actorId: requireKnown({ ids: userIdByEmail, key: audit.actorEmail }),
        id: deriveSeedId({
          kind: 'assignment-audit',
          parentIds: [assignmentId, audit.action],
        }),
        action: audit.action,
        reason: audit.reason,
        occurredAt: audit.occurredAt,
      };
    }),
  });

  return cycle;
}

interface AssignmentIdOfInput {
  write: AssignmentWrite;
  volunteerIdByEmail: Map<string, string>;
}

export function assignmentIdOf({
  write,
  volunteerIdByEmail,
}: AssignmentIdOfInput): string {
  return deriveSeedId({
    kind: 'assignment',
    parentIds: [
      write.target.shift.id,
      requireKnown({ ids: volunteerIdByEmail, key: write.email }),
    ],
  });
}

interface WriteStaffedScheduleInput {
  db: SeedWriter;
  churchId: string;
  timeZone: string;
  cycle: SeededHistoricalCycle;
  ledger: StaffingLedger;
  volunteerIdByEmail: Map<string, string>;
  userIdByEmail: Map<string, string>;
  /** Writes assigned by then were told by the whole-Schedule publish. */
  publishedAt: Instant;
  /** When the recipient opened their publish notice; `undefined` leaves it unread. */
  readAt: (input: EmailInput) => Instant | undefined;
  /** The Assignments each Volunteer's frozen baseline holds, and when it was written. */
  told: { writes: readonly AssignmentWrite[]; at: Instant };
}

/**
 * A staffed Schedule as the product leaves it: every Assignment with its
 * `created` audit by the leader who made it (a reassigned-away row was
 * deleted, audit and all), each Volunteer's frozen baseline, and the
 * whole-Schedule publish notice of everyone assigned by then.
 */
export async function writeStaffedSchedule({
  db,
  churchId,
  timeZone,
  cycle,
  ledger,
  volunteerIdByEmail,
  userIdByEmail,
  publishedAt,
  readAt,
  told,
}: WriteStaffedScheduleInput): Promise<void> {
  const idOf = (write: AssignmentWrite): string =>
    assignmentIdOf({ write, volunteerIdByEmail });
  const userIdOf = ({ email }: EmailInput): string =>
    requireKnown({ ids: userIdByEmail, key: email });

  // Each table in one statement: a row per statement made the load crawl
  // against a distant database.
  const kept = ledger.writes.flatMap((write) =>
    write.outcome === 'reassigned' ? [] : [{ write, status: write.outcome }],
  );
  await buildAssignments({
    db,
    churchId,
    assignments: kept.map(({ write, status }) => ({
      participationId: write.target.shift.participationId,
      shiftId: write.target.shift.id,
      volunteerId: requireKnown({ ids: volunteerIdByEmail, key: write.email }),
      roleId: write.target.requirement.roleId,
      shiftRequirementId: write.target.requirement.id,
      id: idOf(write),
      status,
      reason: write.reason,
      assignedAt: write.assignedAt,
      assignedBy: userIdOf({ email: write.assignedByEmail }),
    })),
  });
  await buildAssignmentAudits({
    db,
    churchId,
    audits: kept.map(({ write }) => ({
      assignmentId: idOf(write),
      actorId: userIdOf({ email: write.assignedByEmail }),
      id: deriveSeedId({
        kind: 'assignment-audit',
        parentIds: [idOf(write), 'created'],
      }),
      action: 'created',
      reason: write.createdReason,
      occurredAt: write.assignedAt,
    })),
  });

  const byRecipient = (
    writes: readonly AssignmentWrite[],
  ): AssignmentWrite[][] => {
    const groups = new Map<string, AssignmentWrite[]>();
    for (const write of writes) {
      const key = `${write.target.shift.ministryId}|${write.email}`;
      groups.set(key, [...(groups.get(key) ?? []), write]);
    }
    return [...groups.values()];
  };
  const linesOf = (writes: readonly AssignmentWrite[]) =>
    writes.map((write) => ({
      assignmentId: idOf(write),
      shiftId: write.target.shift.id,
      eventId: write.target.shift.eventId,
      eventTitle: write.target.shift.eventTitle,
      eventStart: write.target.shift.eventStart,
      eventEnd: write.target.shift.eventEnd,
      startsAt: write.target.shift.start,
      endsAt: write.target.shift.end,
      roleId: write.target.requirement.roleId,
      roleName: write.target.requirement.roleName,
      sectorId: write.target.requirement.sectorId,
      sectorName: write.target.requirement.sectorName,
    }));

  const toldRows = byRecipient(told.writes).flatMap((writes) => {
    const [first] = writes;
    if (!first) return [];
    return [
      {
        churchId,
        ministryId: first.target.shift.ministryId,
        cycleId: cycle.id,
        volunteerId: requireKnown({
          ids: volunteerIdByEmail,
          key: first.email,
        }),
        assignments: linesOf(writes),
        toldAt: toDate({ instant: told.at }),
      },
    ];
  });
  if (toldRows.length > 0) {
    await db.insert(scheduleLastTold).values(toldRows);
  }

  const published = ledger.writes.filter(
    (write) =>
      compareInstants({ left: write.assignedAt, right: publishedAt }) <= 0,
  );
  const notices: NotificationSeed[] = [];
  for (const writes of byRecipient(published)) {
    const [first] = writes;
    if (!first) continue;
    const { email } = first;
    const { shift } = first.target;
    const userId = userIdOf({ email });
    notices.push({
      userId,
      churchId,
      id: deriveSeedId({
        kind: 'notification',
        parentIds: ['schedule_published', cycle.id, shift.ministryId, userId],
      }),
      sourceOutboxId: deriveSeedId({
        kind: 'notification-outbox',
        parentIds: ['schedule_published', cycle.id, shift.ministryId, userId],
      }),
      payload: {
        kind: 'schedule_published',
        data: {
          cycleId: cycle.id,
          cycleName: cycleNameOf({ startDate: cycle.startDate }),
          ministryId: shift.ministryId,
          ministryName: shift.ministryName,
          churchTimezone: timeZone,
          shifts: linesOf(writes).map(
            ({ eventTitle, startsAt, endsAt, roleName, sectorName }) => ({
              eventTitle,
              startsAt,
              endsAt,
              roleName,
              sectorName,
            }),
          ),
        },
      },
      createdAt: publishedAt,
      readAt: readAt({ email }),
    });
  }
  await buildNotifications({ db, notifications: notices });
}

interface InstantInput {
  instant: Instant;
}

interface EmailInput {
  email: string;
}

interface DayTimeAtInput {
  day: CalendarDay;
  time: string;
}

interface ShiftMomentInput {
  shift: PlannedShift;
}

export interface LoadDevelopmentUpcomingCycleInput
  extends Omit<LoadDevelopmentHistoryInput, 'history'> {
  /** Ministry leaders seated outside the schedules, e.g. one with no Role. */
  leadersOutsideSchedules: readonly RoleLessLeaderBlueprint[];
  /** Ministries a leader added the ChurchAdmin to before the Ask. */
  churchAdminMinistryNames: readonly string[];
}

/**
 * Two months after the anchor's: an open Cycle (with the leaders'
 * ready-to-prepare notifications Open writes) whose every Ministry slice has
 * asked for availability and had every Membership confirm, with no
 * Assignments, so the Assignment proposal has hundreds of needs to fill.
 */
export async function loadDevelopmentUpcomingCycle({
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
  leadersOutsideSchedules,
  churchAdminMinistryNames,
}: LoadDevelopmentUpcomingCycleInput): Promise<SeededHistoricalCycle> {
  const startDate = addCalendarMonths({ day: anchor, months: 2 });
  const cycle: SeededHistoricalCycle = {
    id: deriveSeedId({ kind: 'cycle', parentIds: [churchId, 'upcoming'] }),
    startDate,
    endDate: addCalendarDays({
      day: addCalendarMonths({ day: anchor, months: 3 }),
      days: -1,
    }),
  };
  await buildCycle({
    db,
    churchId,
    id: cycle.id,
    name: cycleNameOf({ startDate: cycle.startDate }),
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    state: 'open',
  });
  const ministryOrder = [
    ...new Set(gatherings.servingRules.map((rule) => rule.ministry.name)),
  ];
  const plannedEvents = planEvents({
    window: cycle,
    timeZone,
    gatherings,
    seededGatherings,
  });
  const shifts: PlannedShift[] = [];
  for (const plannedEvent of plannedEvents) {
    shifts.push(
      ...(await materializeEvent({
        db,
        churchId,
        cycleId: cycle.id,
        plannedEvent,
        ministries,
        ministryOrder,
        participationState: 'availability_requested',
        eventStatus: 'scheduled',
      })),
    );
  }
  await markPublicEventChanges({ db, churchId, cycleId: cycle.id });
  const confirmedAt = instantAt({
    day: addCalendarDays({ day: anchor, days: -1 }),
    time: '20:00',
    timeZone,
  });
  await askAvailabilityRound({
    db,
    churchId,
    cycle,
    directory,
    history: {
      unavailability: [],
      resolvedOverlaps: [],
      crossMinistryService: [],
      shortfalls: [],
      unreadNotificationEmails: [],
    },
    ministries,
    volunteerIdByEmail,
    shifts,
    ledger: new StaffingLedger({
      directory,
      ministryBlueprints: new Map(
        directory.ministries.map((ministry) => [ministry.name, ministry]),
      ),
    }),
    confirmedAt,
  });
  await askChurchAdminDirectAdds({
    db,
    churchId,
    cycleId: cycle.id,
    adminUserId: requireKnown({
      ids: userIdByEmail,
      key: directory.churchAdmin.email,
    }),
    ministryIds: churchAdminMinistryNames.map(
      (name) => requireMinistry({ ministries, name }).ministryId,
    ),
    confirmedAt,
  });
  // Ask's record per serving Schedule, so the opener and Remind see it asking.
  for (const name of ministryOrder) {
    const { ministryId } = requireMinistry({ ministries, name });
    await db.insert(availabilityAsk).values({
      id: deriveSeedId({
        kind: 'availability-ask',
        parentIds: [cycle.id, ministryId],
      }),
      churchId,
      ministryId,
      cycleId: cycle.id,
      askedAt: toDate({
        instant: instantAt({
          day: addCalendarDays({ day: anchor, days: -1 }),
          time: '14:00',
          timeZone,
        }),
      }),
    });
  }
  await notifyCycleReadyToPrepare({
    db,
    churchId,
    cycle,
    eventCount: plannedEvents.length,
    directory,
    leadersOutsideSchedules,
    ministries,
    userIdByEmail,
    sentAt: instantAt({
      day: addCalendarDays({ day: anchor, days: -3 }),
      time: '09:00',
      timeZone,
    }),
    readAt: instantAt({
      day: addCalendarDays({ day: anchor, days: -2 }),
      time: '08:00',
      timeZone,
    }),
  });
  return cycle;
}

interface AskChurchAdminDirectAddsInput {
  db: SeedWriter;
  churchId: string;
  cycleId: string;
  adminUserId: string;
  ministryIds: readonly string[];
  confirmedAt: Instant;
}

/**
 * The ChurchAdmin's direct-add memberships, seated outside the blueprint's
 * schedules, were asked and confirmed with everyone else (ADR-0020).
 */
async function askChurchAdminDirectAdds({
  db,
  churchId,
  cycleId,
  adminUserId,
  ministryIds,
  confirmedAt,
}: AskChurchAdminDirectAddsInput): Promise<void> {
  const volunteerId = deriveSeedId({
    kind: 'volunteer',
    parentIds: [churchId, adminUserId],
  });
  for (const ministryId of ministryIds) {
    const membershipId = deriveSeedId({
      kind: 'ministry-membership',
      parentIds: [ministryId, volunteerId],
    });
    await buildConfirmedAvailabilityCheck({
      db,
      churchId,
      cycleId,
      ministryMembershipId: membershipId,
      id: deriveSeedId({
        kind: 'availability-check',
        parentIds: [cycleId, membershipId],
      }),
      confirmedAt,
    });
  }
}

interface MarkPublicEventChangesInput {
  db: SeedWriter;
  churchId: string;
  cycleId: string;
}

/**
 * The open Cycle's Public Events as visitors meet them after Open: the first
 * Sunday's 10:30 block moved twice (as-opened, a day later, then back to its
 * current time), the second Sunday's 08:00 block cancelled. Written directly, like
 * the rest of the fixture graph (ADR 0006).
 */
async function markPublicEventChanges({
  db,
  churchId,
  cycleId,
}: MarkPublicEventChangesInput): Promise<void> {
  const blocks = await db
    .select({
      id: eventTimeBlock.id,
      eventId: eventTimeBlock.eventId,
      start: eventTimeBlock.startTime,
      end: eventTimeBlock.endTime,
      label: eventTimeBlock.label,
    })
    .from(eventTimeBlock)
    .innerJoin(event, eq(eventTimeBlock.eventId, event.id))
    .where(
      and(
        eq(event.cycleId, cycleId),
        eq(eventTimeBlock.isPublic, true),
        inArray(eventTimeBlock.label, ['Culto 08:00', 'Culto 10:30']),
      ),
    )
    .orderBy(asc(eventTimeBlock.startTime));
  const moved = blocks.find((block) => block.label === 'Culto 10:30');
  // 08:00 has no Kids, so cancelling it leaves the Kids proposal intact.
  const cancelled = blocks.filter((block) => block.label === 'Culto 08:00')[1];
  if (!moved || !cancelled) return;

  const currentStart = fromDate({ date: moved.start });
  const currentEnd = fromDate({ date: moved.end });
  const shifted = (minutes: number) => ({
    start: addMinutes({ instant: currentStart, minutes }),
    end: addMinutes({ instant: currentEnd, minutes }),
  });
  const asOpened = shifted(-120);
  const hop = shifted(1440);
  await buildEventTimeBlockMove({
    db,
    churchId,
    id: deriveSeedId({
      kind: 'event-time-block-move',
      parentIds: [moved.id, 'first'],
    }),
    movedAt: shifted(-2880).start,
    eventTimeBlockId: moved.id,
    previousStart: asOpened.start,
    previousEnd: asOpened.end,
    newStart: hop.start,
    newEnd: hop.end,
  });
  await buildEventTimeBlockMove({
    db,
    churchId,
    id: deriveSeedId({
      kind: 'event-time-block-move',
      parentIds: [moved.id, 'second'],
    }),
    movedAt: shifted(-1440).start,
    eventTimeBlockId: moved.id,
    previousStart: hop.start,
    previousEnd: hop.end,
    newStart: currentStart,
    newEnd: currentEnd,
  });
  await db
    .update(eventTimeBlock)
    .set({ status: 'cancelled' })
    .where(eq(eventTimeBlock.id, cancelled.id));
}

interface LedMinistry {
  id: string;
  name: string;
}

interface LeadInput {
  email: string;
  ministryName: string;
}

interface NotifyCycleReadyToPrepareInput {
  db: SeedWriter;
  churchId: string;
  cycle: SeededHistoricalCycle;
  eventCount: number;
  directory: ChurchDirectoryBlueprint;
  leadersOutsideSchedules: readonly RoleLessLeaderBlueprint[];
  ministries: Map<string, SeededMinistryStructure>;
  userIdByEmail: Map<string, string>;
  sentAt: Instant;
  readAt: Instant;
}

/**
 * What Open leaves each Ministry leader: one inbox Notification listing every
 * Ministry they lead, as the outbox delivers `cycle_ready_to_prepare`.
 */
async function notifyCycleReadyToPrepare({
  db,
  churchId,
  cycle,
  eventCount,
  directory,
  leadersOutsideSchedules,
  ministries,
  userIdByEmail,
  sentAt,
  readAt,
}: NotifyCycleReadyToPrepareInput): Promise<void> {
  const ledByEmail = new Map<string, LedMinistry[]>();
  const lead = ({ email, ministryName }: LeadInput): void => {
    const { ministryId } = requireMinistry({ ministries, name: ministryName });
    const led = ledByEmail.get(email) ?? [];
    led.push({ id: ministryId, name: ministryName });
    ledByEmail.set(email, led);
  };
  for (const ministryBlueprint of directory.ministries) {
    for (const group of ministryBlueprint.schedule) {
      if (!group.seat.ministryLeader) continue;
      for (const { email } of group.people) {
        lead({ email, ministryName: ministryBlueprint.name });
      }
    }
  }
  for (const { person, ministry } of leadersOutsideSchedules) {
    lead({ email: person.email, ministryName: ministry.name });
  }
  const notices: NotificationSeed[] = [];
  for (const [email, led] of ledByEmail) {
    const userId = requireKnown({ ids: userIdByEmail, key: email });
    notices.push({
      userId,
      churchId,
      id: deriveSeedId({
        kind: 'notification',
        parentIds: ['cycle_ready_to_prepare', cycle.id, userId],
      }),
      sourceOutboxId: deriveSeedId({
        kind: 'notification-outbox',
        parentIds: ['cycle_ready_to_prepare', cycle.id, userId],
      }),
      payload: {
        kind: 'cycle_ready_to_prepare',
        data: {
          cycleId: cycle.id,
          cycleName: cycleNameOf({ startDate: cycle.startDate }),
          cycleStartDate: cycle.startDate,
          cycleEndDate: cycle.endDate,
          eventCount,
          ministries: led,
        },
      },
      createdAt: sentAt,
      readAt,
    });
  }
  await buildNotifications({ db, notifications: notices });
}
