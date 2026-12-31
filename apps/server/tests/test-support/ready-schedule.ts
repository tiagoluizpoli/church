import { event } from '@church/db';
import { fromDate } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import {
  after,
  buildBlock,
  buildPerson,
  buildServingMinistry,
  CHURCH,
  DAY_MS,
  HOUR_MS,
} from './church-modules';
import type { UserHeaderApp } from './user-header-app';
import { buildRole, buildSector } from '@/seeds/builders/ministry';
import {
  buildAssignment,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import { testDb as db } from '@/tests/integration/repositories/setup';

interface BuildReadyScheduleInput {
  server: () => UserHeaderApp;
  churchId?: string;
  /** Who publishes: an Owner or Admin of the Church. */
  as?: string;
  /** The User id of the one person assigned, a Church Member. */
  person?: string;
}

/** A Schedule ready to publish, in a Cycle whose one block is days away, with one person assigned. */
export async function buildReadySchedule({
  server,
  churchId = CHURCH,
  as = 'olga',
  person = 'vera',
}: BuildReadyScheduleInput) {
  const start = 6 * DAY_MS;
  const block = await buildBlock({ churchId, start, end: start + HOUR_MS });
  const ministryId = await buildServingMinistry({
    churchId,
    name: 'Louvor',
    blockId: block.id,
    prepMinutes: 0,
    wrapUpMinutes: 0,
  });
  const inMinistry = { db, churchId, ministryId };
  const role = await buildRole({ ...inMinistry, name: 'Voz' });
  await buildPerson({ key: person, church: churchId });
  const volunteer = await buildVolunteer({ db, churchId, userId: person });
  await buildMinistryMembership({
    ...inMinistry,
    volunteerId: volunteer.id,
    ministryAccessLevel: 'volunteer',
    roleIds: [role.id],
  });
  const participation = await buildMinistryParticipation({
    ...inMinistry,
    eventId: block.eventId,
    state: 'assigning',
    // Already served, by the Ministry's own builder.
    eventTimeBlockIds: [],
  });
  const inSchedule = { db, churchId, participationId: participation.id };
  const shift = await buildShift({
    ...inSchedule,
    eventTimeBlockId: block.id,
    start: after(start),
    end: fromDate({ date: block.endTime }),
    label: 'Manhã',
  });
  const sector = await buildSector({ ...inMinistry, name: 'Palco' });
  const inShift = { ...inSchedule, shiftId: shift.id, roleId: role.id };
  const requirement = await buildShiftRequirement({
    ...inShift,
    sectorId: sector.id,
    peopleNeeded: 1,
  });
  const assignment = await buildAssignment({
    ...inShift,
    shiftRequirementId: requirement.id,
    volunteerId: volunteer.id,
    status: 'pending',
  });
  const [inCycle] = await db
    .select({ cycleId: event.cycleId })
    .from(event)
    .where(eq(event.id, block.eventId));
  const cycleId = inCycle?.cycleId;
  if (!cycleId) throw new Error('The block has no Cycle.');
  const publish = () =>
    server().call({
      as,
      church: churchId,
      method: 'POST',
      path: `/assign/cycles/${cycleId}/publish?ministryId=${ministryId}`,
      payload: { confirmBelowFull: true },
    });
  return {
    publish,
    userId: person,
    cycleId,
    ministryId,
    eventId: block.eventId,
    blockId: block.id,
    roleId: role.id,
    sectorId: sector.id,
    shiftId: shift.id,
    volunteerId: volunteer.id,
    assignmentId: assignment.id,
    participationId: participation.id,
  };
}
