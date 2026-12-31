import { assignment, outboxMessage, swapRequest } from '@church/db';
import { resetClock, setTestClock } from '@lunalabs/time';
import { and, asc, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UndoKey } from '@/modules/core/domain/branded-ids/undo-key';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import { SwapRequestId } from '@/modules/scheduling/domain/branded-ids/swap-request-id';
import { schedulingNotificationRequestDataSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { DrizzleSwapRequestRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-swap-request.repository';
import { buildSector } from '@/seeds/builders/ministry';
import { buildAssignment } from '@/seeds/builders/scheduling';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  schedulingTestDb as db,
  resetSchedulingPhase3Db,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import {
  createSchedulingManagers,
  seedRequirement,
  seedRole,
  seedRoleQualification,
  seedShift,
  seedVolunteerMembership,
} from '@/tests/test-support/scheduling-schedule.helpers';
import { buildDrizzleSwapRequestManager } from '@/tests/test-support/swap-request-manager';

async function seedOpenRequest() {
  const seed = await seedSchedulingPhase3Base();
  const churchId = seed.churchAId;
  const cycle = await createSchedulingPhase3Cycle({
    churchId,
    name: 'Future',
    startDate: new Date('2030-10-01T00:00:00Z'),
    endDate: new Date('2030-11-01T00:00:00Z'),
    state: 'open',
  });
  const graph = await createSchedulingPhase3EventGraph({
    churchId,
    cycleId: cycle.id,
    ministryId: seed.ministryAId,
    title: 'Sunday',
    start: new Date('2030-10-13T13:00:00Z'),
    end: new Date('2030-10-13T15:00:00Z'),
    status: 'scheduled',
  });
  const role = await seedRole({
    churchId,
    ministryId: seed.ministryAId,
    name: 'Teacher',
  });
  const shift = await seedShift({
    churchId,
    participationId: graph.participation.id,
    eventTimeBlockId: graph.eventTimeBlock.id,
    startTime: graph.eventTimeBlock.startTime,
    endTime: graph.eventTimeBlock.endTime,
    label: 'Morning',
  });
  const requirementInput = {
    churchId,
    participationId: graph.participation.id,
    shiftId: shift.id,
    roleId: role.id,
    peopleNeeded: 1,
  };
  const from = await seedRequirement(requirementInput);
  const otherSector = await buildSector({
    db,
    churchId,
    ministryId: seed.ministryAId,
    name: 'Outro',
  });
  const to = await seedRequirement({
    ...requirementInput,
    sectorId: otherSector.id,
  });
  const { volunteer, membership } = await seedVolunteerMembership({
    churchId,
    ministryId: seed.ministryAId,
    name: 'Maria',
    email: 'maria-covered@test.com',
  });
  const mine = await buildAssignment({
    db,
    churchId,
    participationId: graph.participation.id,
    shiftId: shift.id,
    volunteerId: volunteer.id,
    roleId: role.id,
    shiftRequirementId: from.id,
    status: 'pending',
  });
  const [inserted] = await db
    .insert(swapRequest)
    .values({
      churchId,
      assignmentId: mine.id,
      status: 'open',
      raisedBy: volunteer.userId,
    })
    .returning();
  const request = inserted as NonNullable<typeof inserted>;
  return { seed, churchId, mine, to, request, role, volunteer, membership };
}

/** Managers writing real outbox rows, as the board's own menus do. */
const outboxManagers = () =>
  createSchedulingManagers({
    notifications: new ChurchNotifications({
      schemas: schedulingNotificationRequestDataSchemas,
      outboxRepository: new DrizzleOutboxRepository({ db }),
      churchIdentity: nullChurchIdentity,
      namedFields: notificationNamedFields,
    }),
  });

const outboxPayloads = async (churchId: string) =>
  (
    await db
      .select()
      .from(outboxMessage)
      .where(eq(outboxMessage.churchId, churchId))
      // Rows written in one transaction share createdAt; the Notification kind breaks the tie.
      .orderBy(
        asc(outboxMessage.createdAt),
        asc(sql`${outboxMessage.payload}->>'kind'`),
      )
  ).map((row) => row.payload);

/** The Church identity every enqueued Notification is stamped with. */
const churchIdentity = {
  churchName: 'Scheduling Church A',
  churchAccent: null,
  churchLogoUrl: null,
};

/** The requester's spot as the covered requester Notification freezes it. */
const coveredSpot = {
  eventTitle: 'Sunday',
  roleName: 'Teacher',
  sectorName: 'Geral',
  startsAt: '2030-10-13T13:00:00.000Z',
  endsAt: '2030-10-13T15:00:00.000Z',
};

const rowFor = async (id: string) =>
  (await db.select().from(swapRequest).where(eq(swapRequest.id, id)))[0] ?? {
    closedAt: null,
  };

describe('closing an open swap request as covered', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('closes it, recording who and when, when the Assignment is moved', async () => {
    const { seed, churchId, mine, to, request } = await seedOpenRequest();
    await createSchedulingManagers().assignmentManager.moveParticipationAssignment(
      {
        churchId: ChurchId.from(churchId),
        assignmentId: AssignmentId.from(mine.id),
        shiftRequirementId: to.id,
        actorId: UserId.from(seed.adminUserId),
      } as never,
    );
    expect(await rowFor(request.id)).toMatchObject({
      status: 'covered',
      closedBy: seed.adminUserId,
    });
    expect((await rowFor(request.id)).closedAt).toBeInstanceOf(Date);
  });

  it('closes it, and keeps the row as history, when the Assignment is removed', async () => {
    const { seed, churchId, mine, request } = await seedOpenRequest();
    await createSchedulingManagers().assignmentManager.deleteAssignment({
      churchId: ChurchId.from(churchId),
      assignmentId: AssignmentId.from(mine.id),
      actorId: UserId.from(seed.adminUserId),
    });
    expect(await rowFor(request.id)).toMatchObject({
      status: 'covered',
      assignmentId: mine.id,
      closedBy: seed.adminUserId,
    });
  });

  it('a board remove tells the requester at once that it was covered, with no message', async () => {
    const { seed, churchId, mine, request, volunteer } =
      await seedOpenRequest();
    await outboxManagers().assignmentManager.deleteAssignment({
      churchId: ChurchId.from(churchId),
      assignmentId: AssignmentId.from(mine.id),
      actorId: UserId.from(seed.adminUserId),
    });
    expect(await outboxPayloads(churchId)).toEqual([
      {
        kind: 'swap_request_covered',
        to: { userId: volunteer.userId, churchId },
        data: {
          swapRequestId: request.id,
          ministryId: seed.ministryAId,
          ministryName: 'Scheduling Ministry A',
          ...churchIdentity,
          leaderName: 'Scheduling Admin',
          churchTimezone: 'America/Sao_Paulo',
          shift: coveredSpot,
        },
      },
    ]);
  });

  it('a board reassign also tells the newly placed person, without naming the requester', async () => {
    const { seed, churchId, mine, request, role, volunteer } =
      await seedOpenRequest();
    const placed = await seedVolunteerMembership({
      churchId,
      ministryId: seed.ministryAId,
      name: 'Ana',
      email: 'ana-placed@test.com',
    });
    await seedRoleQualification({
      churchId,
      membershipId: placed.membership.id,
      roleId: role.id,
    });
    const { assignment: replacement } =
      await outboxManagers().assignmentManager.reassignParticipationAssignment({
        churchId: ChurchId.from(churchId),
        assignmentId: AssignmentId.from(mine.id),
        volunteerId: VolunteerId.from(placed.volunteer.id),
        actorId: UserId.from(seed.adminUserId),
      } as never);
    expect(await outboxPayloads(churchId)).toEqual([
      {
        kind: 'swap_request_covered',
        to: { userId: volunteer.userId, churchId },
        data: {
          swapRequestId: request.id,
          ministryId: seed.ministryAId,
          ministryName: 'Scheduling Ministry A',
          ...churchIdentity,
          leaderName: 'Scheduling Admin',
          churchTimezone: 'America/Sao_Paulo',
          shift: coveredSpot,
        },
      },
      {
        kind: 'swap_request_placed',
        to: { userId: placed.volunteer.userId, churchId },
        data: {
          assignmentId: replacement.id,
          ministryId: seed.ministryAId,
          ministryName: 'Scheduling Ministry A',
          ...churchIdentity,
          churchTimezone: 'America/Sao_Paulo',
          shift: coveredSpot,
        },
      },
    ]);
  });

  it('a board move tells the requester at once, naming the spot it left', async () => {
    const { seed, churchId, mine, to, request, volunteer } =
      await seedOpenRequest();
    await outboxManagers().assignmentManager.moveParticipationAssignment({
      churchId: ChurchId.from(churchId),
      assignmentId: AssignmentId.from(mine.id),
      shiftRequirementId: to.id,
      actorId: UserId.from(seed.adminUserId),
    } as never);
    expect(await outboxPayloads(churchId)).toEqual([
      {
        kind: 'swap_request_covered',
        to: { userId: volunteer.userId, churchId },
        data: {
          swapRequestId: request.id,
          ministryId: seed.ministryAId,
          ministryName: 'Scheduling Ministry A',
          ...churchIdentity,
          leaderName: 'Scheduling Admin',
          churchTimezone: 'America/Sao_Paulo',
          shift: coveredSpot,
        },
      },
    ]);
  });

  it('a board edit of an Assignment with no open request sends nothing', async () => {
    const { seed, churchId, mine, request } = await seedOpenRequest();
    await db
      .update(swapRequest)
      .set({ status: 'kept', closedAt: new Date('2030-10-01T00:00:00Z') })
      .where(eq(swapRequest.id, request.id));
    await outboxManagers().assignmentManager.deleteAssignment({
      churchId: ChurchId.from(churchId),
      assignmentId: AssignmentId.from(mine.id),
      actorId: UserId.from(seed.adminUserId),
    });
    expect(await outboxPayloads(churchId)).toEqual([]);
    expect(
      await db
        .select()
        .from(assignment)
        .where(
          and(eq(assignment.churchId, churchId), eq(assignment.id, mine.id)),
        ),
    ).toEqual([]);
  });

  /** The balloon's Trocar: the Ministry's ChurchAdmin puts Ana in Maria's spot. */
  async function coverWithAna() {
    const opened = await seedOpenRequest();
    const { seed, churchId, request, role, membership } = opened;
    // Assigned by the board, so she holds the Role the undo re-checks.
    await seedRoleQualification({
      churchId,
      membershipId: membership.id,
      roleId: role.id,
    });
    const placed = await seedVolunteerMembership({
      churchId,
      ministryId: seed.ministryAId,
      name: 'Ana',
      email: 'ana-placed@test.com',
    });
    await seedRoleQualification({
      churchId,
      membershipId: placed.membership.id,
      roleId: role.id,
    });
    const manager = buildDrizzleSwapRequestManager({ db });
    const command = {
      churchId: ChurchId.from(churchId),
      userId: UserId.from(seed.adminUserId),
      ministryId: MinistryId.from(seed.ministryAId),
      swapRequestId: SwapRequestId.from(request.id),
    };
    const window = await manager.cover({
      ...command,
      replacementVolunteerId: VolunteerId.from(placed.volunteer.id),
      reply: 'Boa viagem',
      placedMessage: 'Obrigada por cobrir',
    });
    return { ...opened, placed, manager, command, window };
  }

  it('a balloon cover tells the requester and the new person once its window ends, with the messages and frozen facts', async () => {
    const { seed, churchId, request, volunteer, placed, window } =
      await coverWithAna();
    const [replacement] = await db
      .select()
      .from(assignment)
      .where(eq(assignment.volunteerId, placed.volunteer.id));
    const rows = await db
      .select()
      .from(outboxMessage)
      .where(eq(outboxMessage.churchId, churchId));
    for (const row of rows) {
      expect(row.undoKey).toBe(window.undoKey);
      expect(row.scheduledFor.toISOString()).toBe(window.endsAt);
    }
    expect(await outboxPayloads(churchId)).toEqual([
      {
        kind: 'swap_request_covered',
        to: { userId: volunteer.userId, churchId },
        data: {
          swapRequestId: request.id,
          ministryId: seed.ministryAId,
          ministryName: 'Scheduling Ministry A',
          ...churchIdentity,
          leaderName: 'Scheduling Admin',
          churchTimezone: 'America/Sao_Paulo',
          shift: coveredSpot,
          message: 'Boa viagem',
        },
      },
      {
        kind: 'swap_request_placed',
        to: { userId: placed.volunteer.userId, churchId },
        data: {
          assignmentId: replacement?.id,
          ministryId: seed.ministryAId,
          ministryName: 'Scheduling Ministry A',
          ...churchIdentity,
          churchTimezone: 'America/Sao_Paulo',
          shift: coveredSpot,
          message: 'Obrigada por cobrir',
        },
      },
    ]);
  });

  it('after a balloon cover is undone, nobody gets anything', async () => {
    const { churchId, manager, command, window } = await coverWithAna();

    await manager.undo({ ...command, undoKey: UndoKey.from(window.undoKey) });

    expect(await outboxPayloads(churchId)).toEqual([]);
  });

  describe('the Replacement’s mark (#1521)', () => {
    beforeEach(() => {
      resetClock();
    });

    const repo = () => new DrizzleSwapRequestRepository({ db });
    const marked = async (churchId: string, assignmentId: string) => {
      const id = AssignmentId.from(assignmentId);
      return {
        listed: await repo().listReplacementAssignmentIds({
          churchId: ChurchId.from(churchId),
          assignmentIds: [id],
        }),
        cover: await repo().findReplacementCover({
          churchId: ChurchId.from(churchId),
          assignmentId: id,
        }),
      };
    };

    async function reassignToAna() {
      const opened = await seedOpenRequest();
      const { seed, churchId, mine, role } = opened;
      const placed = await seedVolunteerMembership({
        churchId,
        ministryId: seed.ministryAId,
        name: 'Ana',
        email: 'ana-placed@test.com',
      });
      await seedRoleQualification({
        churchId,
        membershipId: placed.membership.id,
        roleId: role.id,
      });
      const { assignment: replacement } =
        await outboxManagers().assignmentManager.reassignParticipationAssignment(
          {
            churchId: ChurchId.from(churchId),
            assignmentId: AssignmentId.from(mine.id),
            volunteerId: VolunteerId.from(placed.volunteer.id),
            actorId: UserId.from(seed.adminUserId),
          } as never,
        );
      return { ...opened, replacement };
    }

    it('a board reassign marks the new Assignment, naming the leader and no message', async () => {
      const { churchId, request, replacement } = await reassignToAna();

      expect((await rowFor(request.id)) as object).toMatchObject({
        replacementAssignmentId: replacement.id,
      });
      expect(await marked(churchId, replacement.id)).toEqual({
        listed: [replacement.id],
        cover: { arrangedByName: 'Scheduling Admin', placedMessage: null },
      });
    });

    it('a balloon cover marks the new Assignment only once its window ends, with the leader’s message', async () => {
      const { churchId, placed, window } = await coverWithAna();
      const [replacement] = await db
        .select()
        .from(assignment)
        .where(eq(assignment.volunteerId, placed.volunteer.id));
      const id = replacement?.id as string;

      expect(await marked(churchId, id)).toEqual({ listed: [], cover: null });

      setTestClock({ instant: window.endsAt });
      expect(await marked(churchId, id)).toEqual({
        listed: [id],
        cover: {
          arrangedByName: 'Scheduling Admin',
          placedMessage: 'Obrigada por cobrir',
        },
      });
    });

    it('an undone balloon cover marks nobody', async () => {
      const { request, manager, command, window } = await coverWithAna();

      await manager.undo({ ...command, undoKey: UndoKey.from(window.undoKey) });

      expect((await rowFor(request.id)) as object).toMatchObject({
        replacementAssignmentId: null,
      });
    });

    it('moving the Replacement leaves an ordinary Assignment, with no mark', async () => {
      const { seed, churchId, to, request, replacement } =
        await reassignToAna();

      await outboxManagers().assignmentManager.moveParticipationAssignment({
        churchId: ChurchId.from(churchId),
        assignmentId: AssignmentId.from(replacement.id),
        shiftRequirementId: to.id,
        actorId: UserId.from(seed.adminUserId),
      } as never);

      expect((await rowFor(request.id)) as object).toMatchObject({
        replacementAssignmentId: null,
      });
      expect(await marked(churchId, replacement.id)).toEqual({
        listed: [],
        cover: null,
      });
    });

    it('a cover that leaves the spot open, or moves the requester, marks nobody', async () => {
      const { seed, churchId, mine, to, request } = await seedOpenRequest();

      await outboxManagers().assignmentManager.moveParticipationAssignment({
        churchId: ChurchId.from(churchId),
        assignmentId: AssignmentId.from(mine.id),
        shiftRequirementId: to.id,
        actorId: UserId.from(seed.adminUserId),
      } as never);

      expect((await rowFor(request.id)) as object).toMatchObject({
        status: 'covered',
        replacementAssignmentId: null,
      });
      expect(await marked(churchId, mine.id)).toEqual({
        listed: [],
        cover: null,
      });
    });
  });
});
