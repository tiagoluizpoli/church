import { appConfig } from '@church/app-config';
import { ministryInvitationRole, ministryMembership } from '@church/db';
import { parseInstant } from '@church/time';
import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AvailabilityCheckId,
  ChurchId,
  EventId,
  MinistryParticipationId,
  VolunteerId,
} from '@/domain/branded-ids';
import { DrizzleMinistryInvitationRepository } from '@/infrastructure/repositories/drizzle-ministry-invitation.repository';
import { DrizzleUnavailableShiftRepository } from '@/infrastructure/repositories/drizzle-unavailable-shift.repository';
import { buildMinistryInvitation, buildRole } from '@/seeds/builders/ministry';
import { buildShift } from '@/seeds/builders/scheduling';
import {
  buildAvailabilityCheck,
  buildUnavailableShift,
} from '@/seeds/builders/unavailable-shift';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

const db = schedulingTestDb;

/** Fixed, ordered ids: `uuid(1)` sorts before `uuid(2)`. */
const uuid = (n: number) =>
  `cccccccc-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (time: string) => parseInstant({ value: `2026-08-02T${time}:00Z` });

interface SeededMark {
  /** Id of the mark and of its Shift. */
  n: number;
  /** The Shift's start, `HH:MM` on 2026-08-02; every Shift ends at 11:00. */
  start: string;
}

/** The admin Volunteer's marks on Shifts of one Event, inserted in the given order. */
async function seedMarks({ marks }: { marks: SeededMark[] }) {
  const seed = await seedSchedulingPhase3Base();
  const cycle = await createSchedulingPhase3Cycle({
    churchId: seed.churchAId,
    name: 'Opt-out audit cycle',
    startDate: new Date('2026-08-01T00:00:00.000Z'),
    endDate: new Date('2026-09-01T00:00:00.000Z'),
  });
  const graph = await createSchedulingPhase3EventGraph({
    churchId: seed.churchAId,
    cycleId: cycle.id,
    ministryId: seed.ministryAId,
    title: 'Sunday Service',
    start: new Date('2026-08-02T08:00:00.000Z'),
    end: new Date('2026-08-02T11:00:00.000Z'),
    status: 'scheduled',
  });
  const [membership] = await db
    .select({ id: ministryMembership.id })
    .from(ministryMembership)
    .where(
      and(
        eq(ministryMembership.volunteerId, seed.adminVolunteerId),
        eq(ministryMembership.ministryId, seed.ministryAId),
      ),
    );
  if (!membership) throw new Error('membership not found');
  const check = await buildAvailabilityCheck({
    db,
    churchId: seed.churchAId,
    cycleId: cycle.id,
    ministryMembershipId: membership.id,
  });
  for (const { n, start } of marks) {
    await buildShift({
      db,
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      id: uuid(n),
      start: at(start),
      end: at('11:00'),
      label: `Shift ${n}`,
    });
    await buildUnavailableShift({
      db,
      churchId: seed.churchAId,
      availabilityCheckId: check.id,
      shiftId: uuid(n),
      id: uuid(n),
    });
  }
  const repo = new DrizzleUnavailableShiftRepository({ db });
  const churchId = ChurchId.from(seed.churchAId);
  const volunteerId = VolunteerId.from(seed.adminVolunteerId);
  const checkId = AvailabilityCheckId.from(check.id);
  return {
    byVolunteers: () =>
      repo.listByVolunteers({ churchId, volunteerIds: [volunteerId] }),
    byParticipation: () =>
      repo.listByParticipation({
        churchId,
        participationId: MinistryParticipationId.from(graph.participation.id),
      }),
    byCheck: () =>
      repo.listUnavailableShiftsByCheck({
        churchId,
        availabilityCheckId: checkId,
      }),
    byChecks: () =>
      repo.listUnavailableShiftsByChecks({
        churchId,
        availabilityCheckIds: [checkId],
      }),
    byVolunteerForEvent: () =>
      repo.listByVolunteerForEvent({
        churchId,
        volunteerId,
        eventId: EventId.from(graph.event.id),
      }),
  };
}

/** A pending Ministry Invitation of Church A offering Roles named as given, granted in that order. */
async function seedInvitationRoles({ roleNames }: { roleNames: string[] }) {
  const seed = await seedSchedulingPhase3Base();
  const invitation = await buildMinistryInvitation({
    db,
    churchId: seed.churchAId,
    ministryId: seed.ministryAId,
    inviteeUserId: seed.adminUserId,
    inviterId: seed.adminUserId,
    expiresAt: new Date('2099-01-01T00:00:00.000Z'),
    ministryAccessLevel: 'volunteer',
  });
  const roleIdsByName = new Map<string, string>();
  for (const [index, name] of roleNames.entries()) {
    const role = await buildRole({
      db,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      id: uuid(100 + index),
      name,
    });
    roleIdsByName.set(name, role.id);
    await db.insert(ministryInvitationRole).values({
      churchId: seed.churchAId,
      ministryInvitationId: invitation.id,
      roleId: role.id,
    });
  }
  const repo = new DrizzleMinistryInvitationRepository({
    db,
    config: appConfig,
  });
  const found = await repo.findById({
    churchId: ChurchId.from(seed.churchAId),
    ministryInvitationId: invitation.id,
  });
  return {
    roleIds: found?.roleIds,
    idOf: (name: string) => roleIdsByName.get(name),
  };
}

// The reads whose `// list-order:` opt-out the #1274 audit found false. Rows
// are inserted in the order the reads return them, with distinct sort keys, so
// these hold before and after each read gets its total ORDER BY.
describe('reads the list-order opt-out audit touches', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it("every unavailable-shift read returns the Volunteer's marks", async () => {
    const reads = await seedMarks({
      marks: [
        { n: 1, start: '08:00' },
        { n: 2, start: '09:00' },
        { n: 3, start: '10:00' },
      ],
    });
    const expected = [uuid(1), uuid(2), uuid(3)];
    for (const read of Object.values(reads)) {
      const marks = await read();
      expect(marks.map((mark) => mark.id)).toEqual(expected);
      expect(marks.map((mark) => mark.shiftId)).toEqual(expected);
    }
  });

  it("findById returns the invitation's Role ids", async () => {
    const { roleIds, idOf } = await seedInvitationRoles({
      roleNames: ['Acolyte', 'Bass', 'Camera'],
    });
    expect(roleIds).toEqual([idOf('Acolyte'), idOf('Bass'), idOf('Camera')]);
  });

  it('findById returns no Role ids for an invitation without Roles', async () => {
    const { roleIds } = await seedInvitationRoles({ roleNames: [] });
    expect(roleIds).toEqual([]);
  });
});

// Each read's total ORDER BY, proven on rows inserted out of order with tied
// sort values.
describe('reads the list-order opt-out audit gave a total order', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  // Marks 3 and 2 tie on their Shift's start; mark 4 starts first.
  const tiedMarks: SeededMark[] = [
    { n: 3, start: '09:00' },
    { n: 1, start: '10:00' },
    { n: 2, start: '09:00' },
    { n: 4, start: '08:00' },
  ];
  const byStartThenId = [uuid(4), uuid(2), uuid(3), uuid(1)];

  it('the unavailable-shift reads return marks by Shift start, then mark id', async () => {
    const { byVolunteers, byParticipation, byCheck, byChecks } =
      await seedMarks({ marks: tiedMarks });
    for (const read of [byVolunteers, byParticipation, byCheck, byChecks]) {
      const marks = await read();
      expect(marks.map((mark) => mark.id)).toEqual(byStartThenId);
    }
  });

  it("listByVolunteerForEvent returns the Volunteer's marks by Shift start, then mark id", async () => {
    const { byVolunteerForEvent } = await seedMarks({ marks: tiedMarks });
    const marks = await byVolunteerForEvent();
    expect(marks.map((mark) => mark.id)).toEqual(byStartThenId);
  });
});
