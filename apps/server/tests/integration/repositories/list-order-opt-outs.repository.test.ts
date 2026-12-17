import { appConfig } from '@church/app-config';
import { ministryInvitationRole, ministryMembership, role } from '@church/db';
import { parseInstant } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { DrizzleMinistryInvitationRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-invitation.repository';
import { AvailabilityCheckId } from '@/modules/scheduling/domain/branded-ids/availability-check-id';
import { MinistryParticipationId } from '@/modules/scheduling/domain/branded-ids/ministry-participation-id';
import { DrizzleUnavailableShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-unavailable-shift.repository';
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

interface SeededRole {
  name: string;
  /** Archived right after it is granted, so a later Role may reuse the name. */
  archived?: boolean;
}

/**
 * A pending Ministry Invitation of Church A offering the given Roles, granted
 * in that order. Ids descend in grant order: the first Role has the largest.
 */
async function seedInvitationRoles({ roles }: { roles: SeededRole[] }) {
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
  for (const [index, { name, archived }] of roles.entries()) {
    const granted = await buildRole({
      db,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      id: uuid(200 - index),
      name,
    });
    roleIdsByName.set(name, granted.id);
    await db.insert(ministryInvitationRole).values({
      churchId: seed.churchAId,
      ministryInvitationId: invitation.id,
      roleId: granted.id,
    });
    if (archived) {
      await db
        .update(role)
        .set({ archivedAt: new Date('2026-07-01T00:00:00.000Z') })
        .where(eq(role.id, granted.id));
    }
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
      roles: [{ name: 'Acolyte' }, { name: 'Bass' }, { name: 'Camera' }],
    });
    expect(roleIds).toEqual([idOf('Acolyte'), idOf('Bass'), idOf('Camera')]);
  });

  it('findById returns no Role ids for an invitation without Roles', async () => {
    const { roleIds } = await seedInvitationRoles({ roles: [] });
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

  it("findById returns the invitation's Role ids by Role name, case-insensitively, then id", async () => {
    // Granted out of name order. The archived "bass" and the active "BASS"
    // tie case-insensitively; "bass", granted first, has the larger id.
    const { roleIds, idOf } = await seedInvitationRoles({
      roles: [
        { name: 'camera' },
        { name: 'bass', archived: true },
        { name: 'Acolyte' },
        { name: 'BASS' },
      ],
    });
    expect(roleIds).toEqual([
      idOf('Acolyte'),
      idOf('BASS'),
      idOf('bass'),
      idOf('camera'),
    ]);
  });
});
