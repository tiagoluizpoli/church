import { randomUUID } from 'node:crypto';
import {
  actuallyServes,
  assignment,
  assignmentAudit,
  cycle,
  event,
  eventTimeBlock,
  eventTimeBlockMove,
  ministryParticipation,
  sector,
  shift,
  shiftRequirement,
} from '@church/db';
import {
  type CalendarDay,
  type Instant,
  parseInstant,
  toDate,
} from '@lunalabs/time';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { SeedWriter } from '../recipe';
import { buildSector } from './ministry';
import {
  requireInsertedRow,
  requireInsertedRows,
} from './require-inserted-row';

/**
 * Direct-state builders for fixture graphs (ADR 0006): they write the rows a
 * journey starts from. A published Participation or an Assignment
 * bypasses the planning and publishing workflows by purpose; the workflows
 * themselves are exercised by the journeys, not seeded through here.
 */

export type SeededCycle = typeof cycle.$inferSelect;
export type SeededEvent = typeof event.$inferSelect;
export type SeededEventTimeBlock = typeof eventTimeBlock.$inferSelect;
export type SeededMinistryParticipation =
  typeof ministryParticipation.$inferSelect;
export type SeededShift = typeof shift.$inferSelect;
export type SeededShiftRequirement = typeof shiftRequirement.$inferSelect;
export type SeededAssignment = typeof assignment.$inferSelect;
export type CycleState = SeededCycle['state'];
/**
 * A seeded Cycle's lifecycle. Past names its provenance, because only an open
 * Cycle carries Open history: an expired draft is Past too, but never opened.
 */
export type SeededCycleLifecycle =
  | Exclude<CycleState, 'past'>
  | 'past-from-draft'
  | 'past-from-open';
export type EventStatus = SeededEvent['status'];
export type ParticipationState = SeededMinistryParticipation['state'];
export type AssignmentStatus = SeededAssignment['status'];

export interface BuildCycleInput {
  db: SeedWriter;
  churchId: string;
  /** Left to the database when a test reads the identifier from the result. */
  id?: string;
  name: string;
  /** First day of the cycle; stored as a date, so no timezone is involved. */
  startDate: CalendarDay;
  endDate: CalendarDay;
  state: SeededCycleLifecycle;
}

interface SeededCycleStateInput {
  lifecycle: SeededCycleLifecycle;
}

interface SeededCycleState {
  state: CycleState;
  hasBeenOpened: boolean;
}

function seededCycleState({
  lifecycle,
}: SeededCycleStateInput): SeededCycleState {
  switch (lifecycle) {
    case 'past-from-draft':
      return { state: 'past', hasBeenOpened: false };
    case 'past-from-open':
      return { state: 'past', hasBeenOpened: true };
    default:
      return { state: lifecycle, hasBeenOpened: lifecycle === 'open' };
  }
}

interface CalendarDayDateInput {
  day: CalendarDay;
}

/** A CalendarDay as the UTC-midnight `Date` the `date` columns round-trip. */
function calendarDayDate({ day }: CalendarDayDateInput): Date {
  return toDate({ instant: parseInstant({ value: `${day}T00:00:00Z` }) });
}

export async function buildCycle({
  db,
  churchId,
  id,
  name,
  startDate,
  endDate,
  state,
}: BuildCycleInput): Promise<SeededCycle> {
  return requireInsertedRow({
    rows: await db
      .insert(cycle)
      .values({
        id,
        churchId,
        name,
        startDate: calendarDayDate({ day: startDate }),
        endDate: calendarDayDate({ day: endDate }),
        ...seededCycleState({ lifecycle: state }),
      })
      .returning(),
    description: `Cycle ${name}`,
  });
}

export interface BuildEventInput {
  db: SeedWriter;
  churchId: string;
  cycleId: string;
  id?: string;
  title: string;
  start: Instant;
  end: Instant;
  status: EventStatus;
  /** The EventTemplate it was generated from; absent for a dynamic Event. */
  sourceTemplateId?: string;
}

export async function buildEvent({
  db,
  churchId,
  cycleId,
  id,
  title,
  start,
  end,
  status,
  sourceTemplateId,
}: BuildEventInput): Promise<SeededEvent> {
  return requireInsertedRow({
    rows: await db
      .insert(event)
      .values({
        id,
        churchId,
        cycleId,
        title,
        start: toDate({ instant: start }),
        end: toDate({ instant: end }),
        status,
        sourceTemplateId,
      })
      .returning(),
    description: `Event ${title}`,
  });
}

export interface BuildEventTimeBlockInput {
  db: SeedWriter;
  churchId: string;
  eventId: string;
  id?: string;
  start: Instant;
  end: Instant;
  label?: string;
  isPublic?: boolean;
  place?: string;
  placeAddressId?: string;
  status?: SeededEventTimeBlock['status'];
  /** The TemplateTimeBlock it was generated from; absent for a dynamic Event. */
  sourceTemplateTimeBlockId?: string;
}

export async function buildEventTimeBlock({
  db,
  churchId,
  ...block
}: BuildEventTimeBlockInput): Promise<SeededEventTimeBlock> {
  const [seeded] = await buildEventTimeBlocks({
    db,
    churchId,
    blocks: [block],
  });
  return requireInsertedRow({
    rows: seeded ? [seeded] : [],
    description: `Event Time Block ${block.id}`,
  });
}

/** One Event Time Block of a set, without the writer and Church they share. */
export type EventTimeBlockSeed = Omit<
  BuildEventTimeBlockInput,
  'db' | 'churchId'
>;

export interface BuildEventTimeBlocksInput {
  db: SeedWriter;
  churchId: string;
  blocks: readonly EventTimeBlockSeed[];
}

/** Event Time Blocks in one statement, returned in the order given. */
export async function buildEventTimeBlocks({
  db,
  churchId,
  blocks,
}: BuildEventTimeBlocksInput): Promise<SeededEventTimeBlock[]> {
  if (blocks.length === 0) return [];
  return requireInsertedRows({
    rows: await db
      .insert(eventTimeBlock)
      .values(
        blocks.map((block) => ({
          id: block.id,
          churchId,
          eventId: block.eventId,
          startTime: toDate({ instant: block.start }),
          endTime: toDate({ instant: block.end }),
          label: block.label,
          isPublic: block.isPublic,
          place: block.place,
          placeAddressId: block.placeAddressId,
          status: block.status,
          sourceTemplateTimeBlockId: block.sourceTemplateTimeBlockId,
        })),
      )
      .returning(),
    expected: blocks.length,
    description: 'Event Time Blocks',
  });
}

export interface BuildEventTimeBlockMoveInput {
  db: SeedWriter;
  churchId: string;
  id?: string;
  eventTimeBlockId: string;
  previousStart: Instant;
  previousEnd: Instant;
  newStart: Instant;
  newEnd: Instant;
  /** Left to the database (now) when the order alone matters. */
  movedAt?: Instant;
}

/** One recorded post-Open move; the first row's previous bounds are the as-opened time. */
export async function buildEventTimeBlockMove({
  db,
  churchId,
  id,
  eventTimeBlockId,
  previousStart,
  previousEnd,
  newStart,
  newEnd,
  movedAt,
}: BuildEventTimeBlockMoveInput): Promise<void> {
  await db.insert(eventTimeBlockMove).values({
    id,
    churchId,
    eventTimeBlockId,
    previousStart: toDate({ instant: previousStart }),
    previousEnd: toDate({ instant: previousEnd }),
    newStart: toDate({ instant: newStart }),
    newEnd: toDate({ instant: newEnd }),
    movedAt: movedAt ? toDate({ instant: movedAt }) : undefined,
  });
}

export interface BuildMinistryParticipationInput {
  db: SeedWriter;
  churchId: string;
  ministryId: string;
  eventId: string;
  id?: string;
  state: ParticipationState;
  /** The Event Time Blocks the Ministry takes part in. */
  eventTimeBlockIds: string[];
}

/** A Ministry's Participation in an Event with its Event Time Block inclusions. */
export async function buildMinistryParticipation({
  db,
  churchId,
  ...participation
}: BuildMinistryParticipationInput): Promise<SeededMinistryParticipation> {
  const [seeded] = await buildMinistryParticipations({
    db,
    churchId,
    participations: [participation],
  });
  return requireInsertedRow({
    rows: seeded ? [seeded] : [],
    description: `Ministry Participation ${participation.id}`,
  });
}

/** One Ministry Participation of a set, without the writer and Church they share. */
export type MinistryParticipationSeed = Omit<
  BuildMinistryParticipationInput,
  'db' | 'churchId'
>;

export interface BuildMinistryParticipationsInput {
  db: SeedWriter;
  churchId: string;
  participations: readonly MinistryParticipationSeed[];
}

/**
 * Ministry Participations with their Event Time Block inclusions, in at most
 * two statements, returned in the order given.
 */
export async function buildMinistryParticipations({
  db,
  churchId,
  participations,
}: BuildMinistryParticipationsInput): Promise<SeededMinistryParticipation[]> {
  if (participations.length === 0) return [];
  // Ids decided here, so inclusions never depend on the returned order.
  const planned = participations.map((participation) => ({
    ...participation,
    id: participation.id ?? randomUUID(),
  }));
  const seeded = requireInsertedRows({
    rows: await db
      .insert(ministryParticipation)
      .values(
        planned.map(({ id, ministryId, eventId, state }) => ({
          id,
          churchId,
          ministryId,
          eventId,
          state,
        })),
      )
      .returning(),
    expected: planned.length,
    description: 'Ministry Participations',
  });

  const served = planned.flatMap((participation) =>
    participation.eventTimeBlockIds.map((eventTimeBlockId) => ({
      churchId,
      ministryId: participation.ministryId,
      eventTimeBlockId,
    })),
  );
  if (served.length > 0) {
    await db.insert(actuallyServes).values(served);
  }

  return seeded;
}

export interface BuildParticipationInclusionsInput {
  db: SeedWriter;
  churchId: string;
  participationId: string;
  eventTimeBlockIds: string[];
}

/** Makes a Participation serve the given Event Time Blocks. */
export async function buildParticipationInclusions({
  db,
  churchId,
  participationId,
  eventTimeBlockIds,
}: BuildParticipationInclusionsInput): Promise<void> {
  if (eventTimeBlockIds.length === 0) return;

  const [participation] = await db
    .select({ ministryId: ministryParticipation.ministryId })
    .from(ministryParticipation)
    .where(eq(ministryParticipation.id, participationId));
  if (!participation) {
    throw new Error(`Ministry Participation not found: ${participationId}`);
  }
  await db.insert(actuallyServes).values(
    eventTimeBlockIds.map((eventTimeBlockId) => ({
      churchId,
      ministryId: participation.ministryId,
      eventTimeBlockId,
    })),
  );
}

export interface BuildShiftInput {
  db: SeedWriter;
  churchId: string;
  participationId: string;
  eventTimeBlockId: string;
  id?: string;
  start: Instant;
  end: Instant;
  label?: string | null;
}

export async function buildShift({
  db,
  churchId,
  ...planned
}: BuildShiftInput): Promise<SeededShift> {
  const [seeded] = await buildShifts({ db, churchId, shifts: [planned] });
  return requireInsertedRow({
    rows: seeded ? [seeded] : [],
    description: `Shift ${planned.id}`,
  });
}

/** One Shift of a set, without the writer and Church they share. */
export type ShiftSeed = Omit<BuildShiftInput, 'db' | 'churchId'>;

export interface BuildShiftsInput {
  db: SeedWriter;
  churchId: string;
  shifts: readonly ShiftSeed[];
}

/** Shifts in one statement, returned in the order given. */
export async function buildShifts({
  db,
  churchId,
  shifts,
}: BuildShiftsInput): Promise<SeededShift[]> {
  if (shifts.length === 0) return [];
  return requireInsertedRows({
    rows: await db
      .insert(shift)
      .values(
        shifts.map((planned) => ({
          id: planned.id,
          churchId,
          participationId: planned.participationId,
          eventTimeBlockId: planned.eventTimeBlockId,
          startTime: toDate({ instant: planned.start }),
          endTime: toDate({ instant: planned.end }),
          label: planned.label,
        })),
      )
      .returning(),
    expected: shifts.length,
    description: 'Shifts',
  });
}

export interface BuildShiftRequirementInput {
  db: SeedWriter;
  churchId: string;
  participationId: string;
  shiftId: string;
  roleId: string;
  id?: string;
  peopleNeeded: number;
  sectorId: string;
  notes?: string;
}

export async function buildShiftRequirement({
  db,
  churchId,
  ...requirement
}: BuildShiftRequirementInput): Promise<SeededShiftRequirement> {
  const [seeded] = await buildShiftRequirements({
    db,
    churchId,
    requirements: [requirement],
  });
  return requireInsertedRow({
    rows: seeded ? [seeded] : [],
    description: `Shift Requirement ${requirement.id}`,
  });
}

/** One Shift Requirement of a set, without the writer and Church they share. */
export type ShiftRequirementSeed = Omit<
  BuildShiftRequirementInput,
  'db' | 'churchId'
>;

export interface BuildShiftRequirementsInput {
  db: SeedWriter;
  churchId: string;
  requirements: readonly ShiftRequirementSeed[];
}

/** Shift Requirements in one statement, returned in the order given. */
export async function buildShiftRequirements({
  db,
  churchId,
  requirements,
}: BuildShiftRequirementsInput): Promise<SeededShiftRequirement[]> {
  if (requirements.length === 0) return [];
  return requireInsertedRows({
    rows: await db
      .insert(shiftRequirement)
      .values(
        requirements.map((requirement) => ({
          id: requirement.id,
          churchId,
          participationId: requirement.participationId,
          shiftId: requirement.shiftId,
          roleId: requirement.roleId,
          peopleNeeded: requirement.peopleNeeded,
          sectorId: requirement.sectorId,
          notes: requirement.notes,
        })),
      )
      .returning(),
    expected: requirements.length,
    description: 'Shift Requirements',
  });
}

export interface BuildAssignmentInput {
  db: SeedWriter;
  churchId: string;
  participationId: string;
  shiftId: string;
  volunteerId: string;
  roleId: string;
  shiftRequirementId: string;
  id?: string;
  status: AssignmentStatus;
  /** Why it was cancelled. */
  reason?: string;
  /** Explicit, so a graph never depends on the wall clock at load time. */
  assignedAt?: Instant;
  /** The User who made the Assignment. */
  assignedBy?: string;
}

/** A seeded Assignment: held by the Person its input names, never a deleted account's place. */
export type SeededHeldAssignment = SeededAssignment & { volunteerId: string };

interface HeldByPersonInput {
  row: SeededAssignment;
}

function heldByPerson({ row }: HeldByPersonInput): SeededHeldAssignment {
  const { volunteerId } = row;
  if (volunteerId === null)
    throw new Error(`Assignment ${row.id} was seeded without a Person`);
  return { ...row, volunteerId };
}

export async function buildAssignment({
  db,
  churchId,
  ...seed
}: BuildAssignmentInput): Promise<SeededHeldAssignment> {
  const [seeded] = await buildAssignments({
    db,
    churchId,
    assignments: [seed],
  });
  return requireInsertedRow({
    rows: seeded ? [seeded] : [],
    description: `Assignment ${seed.id}`,
  });
}

/** One Assignment of a set, without the writer and Church they share. */
export type AssignmentSeed = Omit<BuildAssignmentInput, 'db' | 'churchId'>;

export interface BuildAssignmentsInput {
  db: SeedWriter;
  churchId: string;
  assignments: readonly AssignmentSeed[];
}

/**
 * Assignments in two statements, returned in the order given: each must name
 * a sectored ShiftRequirement of its Church that agrees on Participation,
 * Shift and Role, and takes those three from it.
 */
export async function buildAssignments({
  db,
  churchId,
  assignments,
}: BuildAssignmentsInput): Promise<SeededHeldAssignment[]> {
  if (assignments.length === 0) return [];
  for (const seed of assignments) {
    if (!seed.shiftRequirementId)
      throw new Error('Assignment requires an explicit ShiftRequirement');
  }
  const requirementRows = await db
    .select({
      id: shiftRequirement.id,
      participationId: shiftRequirement.participationId,
      shiftId: shiftRequirement.shiftId,
      roleId: shiftRequirement.roleId,
    })
    .from(shiftRequirement)
    .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
    .where(
      and(
        inArray(
          shiftRequirement.id,
          assignments.map((seed) => seed.shiftRequirementId),
        ),
        eq(shiftRequirement.churchId, churchId),
      ),
    );
  const requirementById = new Map(requirementRows.map((row) => [row.id, row]));
  const rows = assignments.map((seed) => {
    const requirementRow = requirementById.get(seed.shiftRequirementId);
    if (
      !requirementRow ||
      requirementRow.participationId !== seed.participationId ||
      requirementRow.shiftId !== seed.shiftId ||
      requirementRow.roleId !== seed.roleId
    ) {
      throw new Error(
        `No matching ShiftRequirement for assignment on shift ${seed.shiftId} and role ${seed.roleId}`,
      );
    }
    return {
      id: seed.id,
      churchId,
      participationId: requirementRow.participationId,
      shiftId: requirementRow.shiftId,
      volunteerId: seed.volunteerId,
      roleId: requirementRow.roleId,
      shiftRequirementId: requirementRow.id,
      status: seed.status,
      reason: seed.reason,
      assignedAt:
        seed.assignedAt === undefined
          ? undefined
          : toDate({ instant: seed.assignedAt }),
      assignedBy: seed.assignedBy,
    };
  });
  const inserted = requireInsertedRows({
    rows: await db.insert(assignment).values(rows).returning(),
    expected: rows.length,
    description: 'Assignments',
  });
  return inserted.map((row) => heldByPerson({ row }));
}

export type SeededAssignmentAudit = typeof assignmentAudit.$inferSelect;
export type AssignmentAuditAction = SeededAssignmentAudit['action'];

export interface BuildAssignmentAuditInput {
  db: SeedWriter;
  churchId: string;
  assignmentId: string;
  actorId: string;
  id?: string;
  action: AssignmentAuditAction;
  reason?: string;
  /** Explicit, so a graph never depends on the wall clock at load time. */
  occurredAt: Instant;
}

/** One entry of an Assignment's audited history. */
export async function buildAssignmentAudit({
  db,
  churchId,
  ...audit
}: BuildAssignmentAuditInput): Promise<SeededAssignmentAudit> {
  const [seeded] = await buildAssignmentAudits({
    db,
    churchId,
    audits: [audit],
  });
  return requireInsertedRow({
    rows: seeded ? [seeded] : [],
    description: `Assignment Audit ${audit.id}`,
  });
}

/** One Assignment Audit of a set, without the writer and Church they share. */
export type AssignmentAuditSeed = Omit<
  BuildAssignmentAuditInput,
  'db' | 'churchId'
>;

export interface BuildAssignmentAuditsInput {
  db: SeedWriter;
  churchId: string;
  audits: readonly AssignmentAuditSeed[];
}

/** Assignment Audits in one statement, returned in the order given. */
export async function buildAssignmentAudits({
  db,
  churchId,
  audits,
}: BuildAssignmentAuditsInput): Promise<SeededAssignmentAudit[]> {
  if (audits.length === 0) return [];
  return requireInsertedRows({
    rows: await db
      .insert(assignmentAudit)
      .values(
        audits.map((audit) => ({
          id: audit.id,
          churchId,
          assignmentId: audit.assignmentId,
          actorId: audit.actorId,
          action: audit.action,
          reason: audit.reason,
          timestamp: toDate({ instant: audit.occurredAt }),
        })),
      )
      .returning(),
    expected: audits.length,
    description: 'Assignment Audits',
  });
}

export interface BuildAssignedShiftInput {
  db: SeedWriter;
  churchId: string;
  eventId: string;
  participationId: string;
  volunteerId: string;
  roleId: string;
  start: Instant;
  end: Instant;
  status: AssignmentStatus;
}

export interface BuiltAssignedShift {
  eventTimeBlock: SeededEventTimeBlock;
  shift: SeededShift;
  assignment: SeededHeldAssignment;
}

/**
 * A Volunteer's Assignment on a Shift that covers its own Event Time Block over
 * `start`..`end`: the smallest schedule a fixture needs to hold a booking.
 */
export async function buildAssignedShift({
  db,
  churchId,
  eventId,
  participationId,
  volunteerId,
  roleId,
  start,
  end,
  status,
}: BuildAssignedShiftInput): Promise<BuiltAssignedShift> {
  const eventTimeBlock = await buildEventTimeBlock({
    db,
    churchId,
    eventId,
    start,
    end,
  });
  const eventTimeBlockShift = await buildShift({
    db,
    churchId,
    participationId,
    eventTimeBlockId: eventTimeBlock.id,
    start,
    end,
  });
  const [participationRow] = await db
    .select({ ministryId: ministryParticipation.ministryId })
    .from(ministryParticipation)
    .where(eq(ministryParticipation.id, participationId));
  if (!participationRow) {
    throw new Error(`MinistryParticipation ${participationId} was not found`);
  }
  const [firstSector] = await db
    .select({ id: sector.id })
    .from(sector)
    .where(
      and(
        eq(sector.churchId, churchId),
        eq(sector.ministryId, participationRow.ministryId),
      ),
    )
    .orderBy(asc(sector.name), asc(sector.id))
    .limit(1);
  const targetSector =
    firstSector ??
    (await buildSector({
      db,
      churchId,
      ministryId: participationRow.ministryId,
      name: 'Geral',
    }));
  const requirement = await buildShiftRequirement({
    db,
    churchId,
    participationId,
    shiftId: eventTimeBlockShift.id,
    roleId,
    sectorId: targetSector.id,
    peopleNeeded: 1,
  });
  const booked = await buildAssignment({
    db,
    churchId,
    participationId,
    shiftId: eventTimeBlockShift.id,
    volunteerId,
    roleId,
    shiftRequirementId: requirement.id,
    status,
  });

  return {
    eventTimeBlock: eventTimeBlock,
    shift: eventTimeBlockShift,
    assignment: booked,
  };
}
