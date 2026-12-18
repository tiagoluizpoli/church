import {
  cycle,
  event,
  eventTimeBlock,
  ministry,
  swapRequest,
} from '@church/db';
import { fromDate } from '@lunalabs/time';
import { and, asc, desc, eq, gt, isNull } from 'drizzle-orm';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import {
  buildAssignment,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import { buildAvailabilityCheck } from '@/seeds/builders/unavailable-shift';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export const AWKWARD_LEADER = 'awkward-leader';
/** Serves in the two unreachable Ministries: somebody has to be asked and assigned. */
const AWKWARD_VOLUNTEER = 'awkward-volunteer';

export interface AddAwkwardMinistriesInput {
  db: AnyDrizzleDb;
  churchId: string;
  otherChurchId: string;
}

export interface AwkwardMinistries {
  /** Three active Ministries the awkward leader leads, by name. */
  ledIds: string[];
  /** Led too, until it was archived. */
  archivedId: string;
  /** Of another Church, with a leader grant over it all the same. */
  foreignId: string;
  /** Where the awkward leader only serves. */
  servedId: string;
}

interface AddScheduleInput
  extends Pick<AddAwkwardMinistriesInput, 'db' | 'churchId'> {
  ministryId: string;
  volunteerId: string;
}

/** A published place in the latest Open Cycle, asked for, filled and up for a swap. */
async function addSchedule({
  db,
  churchId,
  ministryId,
  volunteerId,
}: AddScheduleInput) {
  const [block] = await db
    .select({
      id: eventTimeBlock.id,
      eventId: event.id,
      cycleId: cycle.id,
      start: eventTimeBlock.startTime,
      end: eventTimeBlock.endTime,
    })
    .from(eventTimeBlock)
    .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
    .innerJoin(cycle, eq(cycle.id, event.cycleId))
    .where(
      and(
        eq(cycle.churchId, churchId),
        eq(cycle.state, 'open'),
        eq(event.status, 'scheduled'),
        eq(eventTimeBlock.status, 'active'),
        gt(eventTimeBlock.startTime, new Date()),
      ),
    )
    .orderBy(
      desc(cycle.startDate),
      asc(eventTimeBlock.startTime),
      asc(eventTimeBlock.id),
    )
    .limit(1);
  if (!block)
    throw new Error('The seed has no block to come in an Open Cycle.');
  const participation = await buildMinistryParticipation({
    db,
    churchId,
    ministryId,
    eventId: block.eventId,
    state: 'published',
    eventTimeBlockIds: [block.id],
  });
  const place = { churchId, participationId: participation.id };
  const newShift = await buildShift({
    db,
    ...place,
    eventTimeBlockId: block.id,
    start: fromDate({ date: block.start }),
    end: fromDate({ date: block.end }),
  });
  const child = { db, churchId, ministryId, name: 'Awkward' };
  const role = await buildRole(child);
  const sector = await buildSector(child);
  const requirement = await buildShiftRequirement({
    db,
    ...place,
    shiftId: newShift.id,
    roleId: role.id,
    sectorId: sector.id,
    peopleNeeded: 3,
  });
  const assigned = await buildAssignment({
    db,
    ...place,
    shiftId: newShift.id,
    roleId: role.id,
    shiftRequirementId: requirement.id,
    volunteerId,
    status: 'pending',
  });
  await db.insert(swapRequest).values({
    churchId,
    assignmentId: assigned.id,
    status: 'open',
    raisedBy: AWKWARD_VOLUNTEER,
  });
  const membership = await buildMinistryMembership({
    db,
    churchId,
    ministryId,
    volunteerId,
    ministryAccessLevel: 'volunteer',
    roleIds: [],
  });
  await buildAvailabilityCheck({
    db,
    churchId,
    cycleId: block.cycleId,
    ministryMembershipId: membership.id,
    state: 'confirmed',
  });
}

/**
 * Beside the development seed: a leader of several Ministries who also serves
 * elsewhere, with two leaderships that must give nothing. The archived Ministry
 * and the one of another Church, which the database allows, carry a whole
 * Schedule each, so a list that showed them would show in every count.
 */
export async function addAwkwardMinistries({
  db,
  churchId,
  otherChurchId,
}: AddAwkwardMinistriesInput): Promise<AwkwardMinistries> {
  const profileOf = async (userId: string) => {
    const email = `${userId}@awkward.test`;
    await buildUser({ db, id: userId, name: userId, email });
    await buildChurchMembership({
      db,
      churchId,
      userId,
      accessLevel: 'member',
    });
    return buildVolunteer({ db, churchId, userId });
  };
  const leader = await profileOf(AWKWARD_LEADER);
  const volunteer = await profileOf(AWKWARD_VOLUNTEER);
  const own = await db
    .select({ id: ministry.id })
    .from(ministry)
    .where(and(eq(ministry.churchId, churchId), isNull(ministry.deletedAt)))
    .orderBy(asc(ministry.name), asc(ministry.id));
  const ledIds = own.slice(0, 3).map(({ id }) => id);
  const servedId = own.at(-1)?.id ?? '';
  const [foreign] = await db
    .select({ id: ministry.id })
    .from(ministry)
    .where(eq(ministry.churchId, otherChurchId))
    .orderBy(asc(ministry.id))
    .limit(1);
  if (!foreign) throw new Error('The other Church has no Ministry.');
  const archived = await buildMinistry({ db, churchId, name: 'Aaa archived' });
  const unreachable = [archived.id, foreign.id];
  for (const ministryId of [...ledIds, ...unreachable]) {
    await buildMinistryMembership({
      db,
      churchId,
      volunteerId: leader.id,
      ministryId,
      ministryAccessLevel: 'leader',
      roleIds: [],
    });
  }
  await buildMinistryMembership({
    db,
    churchId,
    volunteerId: leader.id,
    ministryId: servedId,
    ministryAccessLevel: 'volunteer',
    roleIds: [],
  });
  for (const ministryId of unreachable) {
    await addSchedule({ db, churchId, ministryId, volunteerId: volunteer.id });
  }
  await db
    .update(ministry)
    .set({ deletedAt: new Date() })
    .where(eq(ministry.id, archived.id));
  return {
    ledIds,
    archivedId: archived.id,
    foreignId: foreign.id,
    servedId,
  };
}
