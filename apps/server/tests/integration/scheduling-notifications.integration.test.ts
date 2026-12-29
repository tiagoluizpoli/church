import { appConfig } from '@church/app-config';
import {
  accessGrant,
  assignment,
  assignmentAudit,
  availabilityAsk,
  availabilityCheck,
  cycle,
  member,
  ministry,
  ministryMembership,
  ministryMembershipRole,
  ministryParticipation,
  notification,
  outboxMessage,
  scheduleLastTold,
  shift,
  shiftRequirement,
  swapRequest,
} from '@church/db';
import { m } from '@church/i18n/messages';
import { OutboxDrainer } from '@lunalabs/notifications';
import {
  type Instant,
  parseCalendarDay,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { and, asc, eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emailTemplates } from '@/main/di/email-templates';
import {
  inboxKinds,
  notificationNamedFields,
} from '@/main/di/notification-kinds';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DbPlanningEventManager } from '@/modules/core/application/db-planning-event-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { SectorId } from '@/modules/core/domain/branded-ids/sector-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { CreateNotificationInput } from '@/modules/core/domain/contracts/infrastructure/notification.repository';
import { coreNotificationRequestDataSchemas } from '@/modules/core/domain/notification-kinds';
import { CycleEventGenerator } from '@/modules/core/domain/services/planning/cycle-event-generator';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventTemplateRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleEventTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleNotificationRepository } from '@/modules/core/infrastructure/repositories/drizzle-notification.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzleTemplatePrecedenceRepository } from '@/modules/core/infrastructure/repositories/drizzle-template-precedence.repository';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { DbAvailabilityCheckManager } from '@/modules/scheduling/application/db-availability-check-manager';
import { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import { MinistryParticipationId } from '@/modules/scheduling/domain/branded-ids/ministry-participation-id';
import { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { ShiftRequirementId } from '@/modules/scheduling/domain/branded-ids/shift-requirement-id';
import { SwapRequestId } from '@/modules/scheduling/domain/branded-ids/swap-request-id';
import type { AvailabilityEmail } from '@/modules/scheduling/domain/contracts/infrastructure/scheduling-email-sender';
import { schedulingNotificationRequestDataSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { buildChurchMembership } from '@/seeds/builders/church';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import {
  buildAssignment,
  buildEventTimeBlock,
} from '@/seeds/builders/scheduling';
import { buildAvailabilityCheck } from '@/seeds/builders/unavailable-shift';
import { buildMinistryMembership } from '@/seeds/builders/volunteer';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { OtelTracing } from '@/shared/infrastructure/services/otel-tracing';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { buildDrizzleAvailabilityOpener } from '@/tests/test-support/availability-opener';
import { buildDrizzleCalendarChanges } from '@/tests/test-support/calendar-changes';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import { schedulesOfAdmin } from '@/tests/test-support/list-access';
import { createMinistryInvitationTestHarness } from '@/tests/test-support/ministry-invitation-test-harness';
import {
  createSchedulingManagers,
  seedInclusion,
  seedRequirement,
  seedRole,
  seedRoleQualification,
  seedShift,
  seedVolunteerMembership,
} from '@/tests/test-support/scheduling-schedule.helpers';
import { buildDrizzleSwapRequestManager } from '@/tests/test-support/swap-request-manager';

const harness = createMinistryInvitationTestHarness({ db: schedulingTestDb });
const { outboxRepository, unitOfWork } = harness;
const notifications = new ChurchNotifications({
  schemas: schedulingNotificationRequestDataSchemas,
  outboxRepository,
  churchIdentity: nullChurchIdentity,
  namedFields: notificationNamedFields,
});
const coreNotifications = new ChurchNotifications({
  schemas: coreNotificationRequestDataSchemas,
  outboxRepository,
  churchIdentity: nullChurchIdentity,
  namedFields: notificationNamedFields,
});

/** Inbox repository whose next `create` calls throw. */
class FlakyInboxRepository extends DrizzleNotificationRepository {
  failuresLeft = 0;

  override async create(input: CreateNotificationInput) {
    if (this.failuresLeft > 0) {
      this.failuresLeft -= 1;
      throw new Error('injected inbox failure');
    }
    return super.create(input);
  }
}

function buildDrainer(
  emailSender: CaptureEmailSender,
  inboxRepository?: DrizzleNotificationRepository,
): OutboxDrainer {
  return new OutboxDrainer({
    outboxRepository,
    kinds: harness.buildKinds({ emailSender }),
    emailTransport: emailSender,
    notifier: harness.buildNotifier({ emailSender, inboxRepository }),
    unitOfWork,
    policy: appConfig.outbox,
    errorReporter: { report: () => undefined },
    tracing: new OtelTracing(),
  });
}

interface BuildAvailabilityManagerInput {
  unitOfWork?: UnitOfWork;
}

function buildAvailabilityManager({
  unitOfWork: uow = unitOfWork,
}: BuildAvailabilityManagerInput = {}): DbAvailabilityCheckManager {
  return new DbAvailabilityCheckManager({
    participationRepository: new DrizzleMinistryParticipationRepository({
      db: schedulingTestDb,
    }),
    availabilityCheckRepository: new DrizzleAvailabilityCheckRepository({
      db: schedulingTestDb,
    }),
    cycleRepository: new DrizzleCycleRepository({ db: schedulingTestDb }),
    ministryRepository: new DrizzleMinistryRepository({
      db: schedulingTestDb,
      reviewAnswers: [],
    }),
    churchRepository: new DrizzleChurchRepository({ db: schedulingTestDb }),
    availabilityOpener: buildDrizzleAvailabilityOpener({
      db: schedulingTestDb,
    }),
    notifications,
    unitOfWork: uow,
    config: appConfig,
  });
}

interface SeedMemberInput {
  name: string;
  email: string;
  withChurchMembership?: boolean;
}

/** A Volunteer in the test Ministry; Church Membership unless it is withheld. */
async function seedMember({
  name,
  email,
  withChurchMembership = true,
}: SeedMemberInput) {
  const seeded = await seedVolunteerMembership({
    churchId: ids.churchId,
    ministryId: ids.ministryId,
    name,
    email,
  });
  if (withChurchMembership) {
    await buildChurchMembership({
      db: schedulingTestDb,
      churchId: ids.churchId,
      userId: seeded.volunteer.userId,
      accessLevel: 'member',
    });
  }
  return seeded;
}

const ids = { churchId: '', ministryId: '', adminUserId: '' };
let cycleId = '';
let participationId = '';
let eventId = '';
let eventTimeBlockId = '';

beforeEach(async () => {
  await resetSchedulingPhase3Db();
  const seed = await seedSchedulingPhase3Base();
  ids.churchId = seed.churchAId;
  ids.ministryId = seed.ministryAId;
  ids.adminUserId = seed.adminUserId;
  const cycle = await createSchedulingPhase3Cycle({
    churchId: seed.churchAId,
    name: 'December 2026',
    startDate: new Date('2026-12-01T00:00:00.000Z'),
    endDate: new Date('2027-01-01T00:00:00.000Z'),
    state: 'open',
  });
  const graph = await createSchedulingPhase3EventGraph({
    churchId: seed.churchAId,
    cycleId: cycle.id,
    ministryId: seed.ministryAId,
    title: 'Christmas Vigil',
    // 02:30 UTC is 23:30 the day before in the Church Timezone (America/Sao_Paulo).
    start: new Date('2026-12-25T02:30:00.000Z'),
    end: new Date('2026-12-25T04:00:00.000Z'),
    status: 'scheduled',
  });
  cycleId = cycle.id;
  participationId = graph.participation.id;
  eventId = graph.event.id;
  eventTimeBlockId = graph.eventTimeBlock.id;
});

async function seedNeededShift(roleIds: string[]) {
  const shift = await seedShift({
    churchId: ids.churchId,
    participationId,
    eventTimeBlockId,
    startTime: new Date('2026-12-25T02:30:00.000Z'),
    endTime: new Date('2026-12-25T04:00:00.000Z'),
    label: 'Needed',
  });
  for (const roleId of roleIds) {
    await seedRequirement({
      churchId: ids.churchId,
      participationId,
      shiftId: shift.id,
      roleId,
      peopleNeeded: 1,
    });
  }
}

async function seedRoleHolder(name: string, roleId: string) {
  const seeded = await seedMember({ name, email: `${name}@test.com` });
  await seedRoleQualification({
    churchId: ids.churchId,
    membershipId: seeded.membership.id,
    roleId,
  });
  return seeded.volunteer.userId;
}

/** Asks the Schedule, a needed Role held by each named Volunteer; returns their user ids. */
async function askHolders(...names: string[]) {
  const needed = await seedRole({
    churchId: ids.churchId,
    ministryId: ids.ministryId,
    name: 'Host',
  });
  await seedNeededShift([needed.id]);
  const userIds: string[] = [];
  for (const name of names) {
    userIds.push(await seedRoleHolder(name, needed.id));
  }
  await buildAvailabilityManager().askSchedule(scheduleKey());
  return userIds;
}

const scheduleKey = () => ({
  churchId: ChurchId.from(ids.churchId),
  ministryId: MinistryId.from(ids.ministryId),
  cycleId: CycleId.from(cycleId),
});

interface EventChangedRow {
  to: { userId: string };
  data: { ministries: { id: string }[] };
}

async function outboxRows() {
  return (
    schedulingTestDb
      .select()
      .from(outboxMessage)
      .where(eq(outboxMessage.churchId, ids.churchId))
      // Rows written in one transaction share createdAt; the Notification kind breaks the tie.
      .orderBy(
        asc(outboxMessage.createdAt),
        asc(sql`${outboxMessage.payload}->>'kind'`),
      )
  );
}

/** The planning manager wired to the real repositories and the outbox. */
function buildPlanningManager() {
  return new DbPlanningEventManager({
    cycleEventGenerator: new CycleEventGenerator(),
    calendarChanges: buildDrizzleCalendarChanges({
      db: schedulingTestDb,
      notifications,
    }),
    cycleRepository: new DrizzleCycleRepository({ db: schedulingTestDb }),
    eventRepository: new DrizzlePlanningEventRepository({
      db: schedulingTestDb,
    }),
    precedenceRepository: new DrizzleTemplatePrecedenceRepository({
      db: schedulingTestDb,
    }),
    templateRepository: new DrizzleEventTemplateRepository({
      db: schedulingTestDb,
    }),
    churchRepository: new DrizzleChurchRepository({ db: schedulingTestDb }),
    unitOfWork: new DrizzleUnitOfWork({ db: schedulingTestDb }),
    eventTimeBlockRepository: new DrizzleEventTimeBlockRepository({
      db: schedulingTestDb,
    }),
  });
}

describe('scheduling Notifications through enqueue and the drainer', () => {
  // Inside the December Cycle's askable window, whatever day the suite runs.
  beforeEach(() => {
    setTestClock({ instant: '2026-11-02T12:00:00.000Z' as Instant });
  });
  afterEach(() => resetClock());

  const askOneMember = () => askHolders('ana');

  async function dropCycle() {
    await schedulingTestDb.execute('SET session_replication_role = replica');
    await schedulingTestDb.delete(cycle).where(eq(cycle.id, cycleId));
    await schedulingTestDb.execute('SET session_replication_role = DEFAULT');
  }

  async function dueNow() {
    await schedulingTestDb
      .update(outboxMessage)
      .set({ scheduledFor: new Date(0) });
  }

  it('freezes the facts at first resolution: a retry writes the inbox row after the Cycle is gone', async () => {
    await askOneMember();
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const inbox = new FlakyInboxRepository({
      db: schedulingTestDb,
      inboxKinds,
    });
    inbox.failuresLeft = 100;
    const drainer = buildDrainer(emailSender, inbox);

    await drainer.drainOnce({ limit: 10 });
    expect(await schedulingTestDb.select().from(notification)).toHaveLength(0);
    expect(emailSender.sent.length).toBeGreaterThan(0);
    const emailsBefore = emailSender.sent.length;

    await dropCycle();
    inbox.failuresLeft = 0;
    await dueNow();
    await drainer.drainOnce({ limit: 10 });

    const rows = await schedulingTestDb.select().from(notification);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.data).toMatchObject({ cycleName: 'December 2026' });
    expect(emailSender.sent).toHaveLength(emailsBefore);
    expect((await outboxRows()).every((row) => row.status === 'sent')).toBe(
      true,
    );
  });

  it('carries the Church name and a single-word first name to the email', async () => {
    await askOneMember();
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(emailSender.sent[0]).toMatchObject({
      recipientFirstName: expect.stringMatching(/^\S+$/),
      churchName: expect.any(String),
    });
  });

  it('settles every sink as skipped, not failed, when the Cycle is gone before first resolution', async () => {
    await askOneMember();
    await dropCycle();
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.sent).toHaveLength(0);
    expect(await schedulingTestDb.select().from(notification)).toHaveLength(0);
    expect(await outboxRows()).toSatisfy(
      (rows: { status: string; channelOutcomes: unknown }[]) =>
        rows.every(
          (row) =>
            row.status === 'sent' &&
            JSON.stringify(row.channelOutcomes) ===
              JSON.stringify({ email: 'skipped', inbox: 'skipped' }),
        ),
    );
  });

  it('Ask enqueues availability_opened per needed-Role holder and delivers one email and one inbox entry each', async () => {
    const [first, second] = await askHolders('ana', 'bia');

    const storedParticipation = await schedulingTestDb
      .select()
      .from(ministryParticipation)
      .where(eq(ministryParticipation.id, participationId));
    expect(storedParticipation[0]?.state).toBe('availability_requested');
    const storedChecks = await schedulingTestDb
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.cycleId, cycleId));
    expect(storedChecks).toHaveLength(2);
    const memberships = await new DrizzleAvailabilityCheckRepository({
      db: schedulingTestDb,
    }).listActiveMemberships(scheduleKey());
    const firstMembership = memberships.find(({ userId }) => userId === first);
    const firstCheck = storedChecks.find(
      ({ ministryMembershipId }) =>
        ministryMembershipId === firstMembership?.ministryMembershipId,
    );
    expect(firstCheck).toBeDefined();
    const queued = await outboxRows();
    expect(queued).toHaveLength(2);
    expect(queued.map((row) => row.payload)).toContainEqual(
      expect.objectContaining({
        kind: 'availability_opened',
        to: { userId: first, churchId: ids.churchId },
        data: {
          cycleId,
          ministryId: ids.ministryId,
          checkId: firstCheck?.id,
          churchLogoUrl: null,
          churchAccent: null,
        },
      }),
    );

    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const drainer = buildDrainer(emailSender);
    expect(await drainer.drainOnce({ limit: 10 })).toEqual({
      claimed: 2,
      sent: 2,
      failed: 0,
    });
    // A replay finds nothing left: no duplicate email or inbox row.
    expect(await drainer.drainOnce({ limit: 10 })).toEqual({
      claimed: 0,
      sent: 0,
      failed: 0,
    });

    expect(emailSender.sent.map((email) => email.kind)).toEqual([
      'availability.opened',
      'availability.opened',
    ]);
    expect(emailSender.sent.map((email) => email.to).sort()).toEqual([
      'ana@test.com',
      'bia@test.com',
    ]);
    for (const email of emailSender.sent) {
      const userId = email.to === 'ana@test.com' ? first : second;
      const membership = memberships.find((row) => row.userId === userId);
      const check = storedChecks.find(
        (row) => row.ministryMembershipId === membership?.ministryMembershipId,
      );
      expect(email).toMatchObject({
        actionUrl: `https://app.test/app/availability/${check?.id}?church=${ids.churchId}`,
      });
      const delivered = emailSender.delivered.find(
        (row) => row.payload.to === email.to,
      );
      expect(delivered?.request.html).toContain(`/availability/${check?.id}`);
    }
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox.map((row) => row.userId).sort()).toEqual(
      [first, second].sort(),
    );
    expect(inbox[0]).toMatchObject({
      kind: 'availability_opened',
      churchId: ids.churchId,
      ministryIds: [ids.ministryId],
      data: {
        cycleId,
        ministryId: ids.ministryId,
        ministryName: 'Scheduling Ministry A',
        cycleName: 'December 2026',
      },
    });
  });

  it('rolls the Notification rows back with the change', async () => {
    const needed = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    await seedNeededShift([needed.id]);
    await seedRoleHolder('ana', needed.id);
    const failingUnitOfWork = {
      run: (fn: Parameters<typeof unitOfWork.run>[0]) =>
        unitOfWork.run(async (tx) => {
          await fn(tx);
          throw new Error('boom');
        }),
    } as unknown as UnitOfWork;

    await expect(
      buildAvailabilityManager({
        unitOfWork: failingUnitOfWork,
      }).askSchedule(scheduleKey()),
    ).rejects.toThrow('boom');

    expect(await outboxRows()).toHaveLength(0);
    const storedParticipation = await schedulingTestDb
      .select()
      .from(ministryParticipation)
      .where(eq(ministryParticipation.id, participationId));
    expect(storedParticipation[0]?.state).toBe('preparing');
    const storedChecks = await schedulingTestDb
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.cycleId, cycleId));
    expect(storedChecks).toHaveLength(0);
  });

  it('Remind enqueues availability_reminder for the still-pending members', async () => {
    await askHolders('ana', 'bia');
    await schedulingTestDb.delete(outboxMessage);

    await buildAvailabilityManager().remindSchedule(scheduleKey());

    const queued = await outboxRows();
    expect(queued).toHaveLength(2);
    expect(queued.every((row) => row.kind === 'notification')).toBe(true);
    const checks = await schedulingTestDb.select().from(availabilityCheck);
    expect(queued.map((row) => row.payload)).toEqual(
      expect.arrayContaining(
        checks.map(({ id }) =>
          expect.objectContaining({
            data: {
              cycleId,
              ministryId: ids.ministryId,
              checkId: id,
              churchLogoUrl: null,
              churchAccent: null,
            },
          }),
        ),
      ),
    );

    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    await buildDrainer(emailSender).drainOnce({ limit: 10 });
    expect(emailSender.sent.map((email) => email.kind)).toEqual([
      'availability.reminder',
      'availability.reminder',
    ]);
    expect(emailSender.sent).toEqual(
      expect.arrayContaining(
        checks.map(({ id }) =>
          expect.objectContaining({
            actionUrl: `https://app.test/app/availability/${id}?church=${ids.churchId}`,
          }),
        ),
      ),
    );
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox.map((row) => row.kind)).toEqual([
      'availability_reminder',
      'availability_reminder',
    ]);
  });

  it('Remind deep-links a newly eligible Volunteer to the check opened by its sweep', async () => {
    await askHolders('ana');
    await schedulingTestDb.delete(outboxMessage);
    const role = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Late Role',
    });
    await seedNeededShift([role.id]);
    const userId = await seedRoleHolder('late', role.id);

    expect(
      await buildAvailabilityManager().remindSchedule(scheduleKey()),
    ).toMatchObject({
      remindedCount: 1,
      newCheckCount: 1,
    });
    const memberships = await new DrizzleAvailabilityCheckRepository({
      db: schedulingTestDb,
    }).listActiveMemberships(scheduleKey());
    const membership = memberships.find((row) => row.userId === userId);
    const checks = await schedulingTestDb.select().from(availabilityCheck);
    const check = checks.find(
      (row) => row.ministryMembershipId === membership?.ministryMembershipId,
    );
    expect(check).toBeDefined();
    expect((await outboxRows()).map((row) => row.payload)).toContainEqual(
      expect.objectContaining({
        kind: 'availability_opened',
        to: { userId, churchId: ids.churchId },
        data: {
          cycleId,
          ministryId: ids.ministryId,
          checkId: check?.id,
          churchLogoUrl: null,
          churchAccent: null,
        },
      }),
    );
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    await buildDrainer(emailSender).drainOnce({ limit: 10 });
    expect(
      emailSender.sent.find((email) => email.to === 'late@test.com'),
    ).toMatchObject({
      kind: 'availability.opened',
      actionUrl: `https://app.test/app/availability/${check?.id}?church=${ids.churchId}`,
    });
    const inbox = await schedulingTestDb
      .select()
      .from(notification)
      .where(eq(notification.userId, userId));
    expect(inbox[0]?.data).toMatchObject({ checkId: check?.id });
  });

  it('refuses to publish a Schedule with no active Assignments', async () => {
    await schedulingTestDb
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.id, participationId));

    const managers = createSchedulingManagers({ notifications });
    await expect(
      managers.participationModules.schedulePublisher.publishCycle({
        churchId: ChurchId.from(ids.churchId),
        cycleId: CycleId.from(cycleId),
        ministryId: MinistryId.from(ids.ministryId),
        userId: UserId.from(ids.adminUserId),
        confirmBelowFull: true,
      }),
    ).rejects.toMatchObject({ code: 'SCHEDULE_HAS_NO_ASSIGNMENTS' });
    expect(await outboxRows()).toHaveLength(0);
    const rows = await schedulingTestDb.select().from(ministryParticipation);
    expect(rows.find((row) => row.id === participationId)?.state).toBe(
      'assigning',
    );
  });

  it('publication notifies assigned Volunteers only, once each, with their own Shifts in the Church Timezone', async () => {
    const assigned = await seedMember({ name: 'Ana', email: 'ana@test.com' });
    const otherAssigned = await seedMember({
      name: 'Bruno',
      email: 'bruno@test.com',
    });
    const unassigned = await seedMember({
      name: 'Unassigned',
      email: 'none@test.com',
    });
    await buildAvailabilityCheck({
      db: schedulingTestDb,
      churchId: ids.churchId,
      cycleId,
      ministryMembershipId: unassigned.membership.id,
    });
    const sibling = await buildMinistry({
      db: schedulingTestDb,
      churchId: ids.churchId,
      name: 'Sibling Ministry',
    });
    const [siblingParticipation] = await schedulingTestDb
      .insert(ministryParticipation)
      .values({
        churchId: ids.churchId,
        ministryId: sibling.id,
        eventId,
        state: 'assigning',
      })
      .returning();
    const role = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    // Two Shifts for one Volunteer still make a single Notification.
    for (const [index, startTime] of [
      new Date('2026-12-25T02:30:00.000Z'),
      new Date('2026-12-25T03:15:00.000Z'),
    ].entries()) {
      const shift = await seedShift({
        churchId: ids.churchId,
        participationId,
        eventTimeBlockId,
        startTime,
        endTime: new Date(startTime.getTime() + 45 * 60 * 1000),
        label: `Shift ${index}`,
      });
      const requirement = await seedRequirement({
        churchId: ids.churchId,
        participationId,
        shiftId: shift.id,
        roleId: role.id,
        peopleNeeded: 1,
      });
      await buildAssignment({
        db: schedulingTestDb,
        churchId: ids.churchId,
        participationId,
        shiftId: shift.id,
        shiftRequirementId: requirement.id,
        volunteerId: assigned.volunteer.id,
        roleId: role.id,
        status: 'pending',
      });
    }
    const otherGraph = await createSchedulingPhase3EventGraph({
      churchId: ids.churchId,
      cycleId,
      ministryId: ids.ministryId,
      title: 'Christmas Morning',
      start: new Date('2026-12-26T10:00:00.000Z'),
      end: new Date('2026-12-26T12:00:00.000Z'),
      status: 'scheduled',
    });
    const otherShift = await seedShift({
      churchId: ids.churchId,
      participationId: otherGraph.participation.id,
      eventTimeBlockId: otherGraph.eventTimeBlock.id,
      label: 'Morning',
      startTime: new Date('2026-12-26T10:00:00.000Z'),
      endTime: new Date('2026-12-26T11:00:00.000Z'),
    });
    const otherRequirement = await seedRequirement({
      churchId: ids.churchId,
      participationId: otherGraph.participation.id,
      shiftId: otherShift.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    await buildAssignment({
      db: schedulingTestDb,
      churchId: ids.churchId,
      participationId: otherGraph.participation.id,
      shiftId: otherShift.id,
      shiftRequirementId: otherRequirement.id,
      volunteerId: assigned.volunteer.id,
      roleId: role.id,
      status: 'pending',
    });
    await buildAssignment({
      db: schedulingTestDb,
      churchId: ids.churchId,
      participationId: otherGraph.participation.id,
      shiftId: otherShift.id,
      shiftRequirementId: otherRequirement.id,
      volunteerId: otherAssigned.volunteer.id,
      roleId: role.id,
      status: 'pending',
    });
    await schedulingTestDb
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.id, otherGraph.participation.id));
    await schedulingTestDb.execute(
      `UPDATE ministry_participation SET state = 'assigning' WHERE id = '${participationId}'`,
    );

    const managers = createSchedulingManagers({ notifications });
    const publishInput = {
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      ministryId: MinistryId.from(ids.ministryId),
      userId: UserId.from(ids.adminUserId),
      confirmBelowFull: true,
    };
    const concurrent = await Promise.allSettled([
      managers.participationModules.schedulePublisher.publishCycle(
        publishInput,
      ),
      managers.participationModules.schedulePublisher.publishCycle(
        publishInput,
      ),
    ]);
    expect(
      concurrent.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      concurrent.filter((result) => result.status === 'rejected'),
    ).toMatchObject([{ reason: { code: 'SCHEDULE_ALREADY_PUBLISHED' } }]);

    await expect(
      managers.participationModules.schedulePublisher.publishCycle({
        churchId: ChurchId.from(ids.churchId),
        cycleId: CycleId.from(cycleId),
        ministryId: MinistryId.from(ids.ministryId),
        userId: UserId.from(ids.adminUserId),
        confirmBelowFull: true,
      }),
    ).rejects.toMatchObject({ code: 'SCHEDULE_ALREADY_PUBLISHED' });
    const states = await schedulingTestDb.select().from(ministryParticipation);
    expect(states.find((row) => row.id === participationId)?.state).toBe(
      'published',
    );
    expect(
      states.find((row) => row.id === siblingParticipation?.id)?.state,
    ).toBe('assigning');
    expect(
      states.find((row) => row.id === otherGraph.participation.id)?.state,
    ).toBe('published');
    const queued = await outboxRows();
    expect(queued).toHaveLength(2);
    expect(queued.map((row) => row.payload)).toContainEqual(
      expect.objectContaining({
        kind: 'schedule_published',
        to: { userId: assigned.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          cycleId,
          ministryId: ids.ministryId,
          shifts: expect.arrayContaining([
            expect.objectContaining({ eventTitle: 'Christmas Vigil' }),
            expect.objectContaining({ eventTitle: 'Christmas Morning' }),
          ]),
        }),
      }),
    );
    expect(queued.map((row) => row.payload)).toContainEqual(
      expect.objectContaining({
        to: { userId: otherAssigned.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          shifts: [
            expect.objectContaining({ eventTitle: 'Christmas Morning' }),
          ],
        }),
      }),
    );

    const snapshots = await schedulingTestDb.select().from(scheduleLastTold);
    expect(snapshots).toHaveLength(2);
    const anaSnapshot = snapshots.find(
      (row) => row.volunteerId === assigned.volunteer.id,
    );
    expect(anaSnapshot).toMatchObject({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      cycleId,
      volunteerId: assigned.volunteer.id,
    });
    expect(anaSnapshot?.assignments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          eventId,
          eventTitle: 'Christmas Vigil',
          roleName: 'Host',
          sectorName: 'Geral',
        }),
        expect.objectContaining({
          eventId: otherGraph.event.id,
          eventTitle: 'Christmas Morning',
          roleName: 'Host',
          sectorName: 'Geral',
        }),
      ]),
    );
    expect(Array.isArray(anaSnapshot?.assignments)).toBe(true);
    if (!Array.isArray(anaSnapshot?.assignments))
      throw new Error('missing snapshot');
    for (const snapshot of anaSnapshot.assignments) {
      expect(snapshot).not.toHaveProperty('swapRequestCovered', true);
    }
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(0);
    await schedulingTestDb
      .update(shiftRequirement)
      .set({ peopleNeeded: 2 })
      .where(eq(shiftRequirement.id, otherRequirement.id));
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(0);
    const destination = await seedShift({
      churchId: ids.churchId,
      participationId: otherGraph.participation.id,
      eventTimeBlockId: otherGraph.eventTimeBlock.id,
      label: 'Later',
      startTime: new Date('2026-12-26T11:00:00.000Z'),
      endTime: new Date('2026-12-26T12:00:00.000Z'),
    });
    const destinationRequirement = await seedRequirement({
      churchId: ids.churchId,
      participationId: otherGraph.participation.id,
      shiftId: destination.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    const [original] = await schedulingTestDb
      .select()
      .from(assignment)
      .where(
        and(
          eq(assignment.volunteerId, assigned.volunteer.id),
          eq(assignment.participationId, participationId),
        ),
      );
    if (!original) throw new Error('missing Assignment');
    const sideSector = await buildSector({
      db: schedulingTestDb,
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Side',
    });
    const sideRequirement = await seedRequirement({
      churchId: ids.churchId,
      participationId,
      shiftId: original.shiftId,
      roleId: role.id,
      sectorId: sideSector.id,
      peopleNeeded: 1,
    });
    await schedulingTestDb
      .update(assignment)
      .set({ shiftRequirementId: sideRequirement.id })
      .where(eq(assignment.id, original.id));
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(1);
    await schedulingTestDb
      .update(assignment)
      .set({ shiftRequirementId: original.shiftRequirementId })
      .where(eq(assignment.id, original.id));
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(0);
    await schedulingTestDb
      .update(assignment)
      .set({
        participationId: otherGraph.participation.id,
        shiftId: destination.id,
        shiftRequirementId: destinationRequirement.id,
      })
      .where(eq(assignment.id, original.id));
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(1);
    await schedulingTestDb
      .update(assignment)
      .set({
        participationId: original.participationId,
        shiftId: original.shiftId,
        shiftRequirementId: original.shiftRequirementId,
      })
      .where(eq(assignment.id, original.id));
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(0);
    const lateAssignment = await buildAssignment({
      db: schedulingTestDb,
      churchId: ids.churchId,
      participationId: otherGraph.participation.id,
      shiftId: otherShift.id,
      shiftRequirementId: otherRequirement.id,
      volunteerId: unassigned.volunteer.id,
      roleId: role.id,
      status: 'pending',
    });
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(1);
    await schedulingTestDb
      .update(assignment)
      .set({ status: 'cancelled' })
      .where(eq(assignment.id, lateAssignment.id));
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(0);
    await schedulingTestDb
      .update(shift)
      .set({ endTime: new Date('2026-12-26T11:30:00.000Z') })
      .where(eq(shift.id, otherShift.id));
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(2);
    await schedulingTestDb
      .update(shift)
      .set({ endTime: new Date('2026-12-26T11:00:00.000Z') })
      .where(eq(shift.id, otherShift.id));
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(0);
    // Later Assignment changes must not alter what publish communicates.
    await schedulingTestDb
      .update(assignment)
      .set({ status: 'cancelled' })
      .where(eq(assignment.volunteerId, assigned.volunteer.id));

    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(1);
    expect(
      (
        await managers.participationModules.scheduleReadModel.listSchedules({
          churchId: publishInput.churchId,
          visibleTo: schedulesOfAdmin(publishInput),
          filters: { period: 'current' },
          limit: 50,
        })
      ).schedules.find(
        (schedule) =>
          schedule.ministry.id === publishInput.ministryId &&
          schedule.cycle.id === publishInput.cycleId,
      )?.affectedVolunteerCount,
    ).toBe(1);

    setTestClock({ instant: '2026-12-27T12:00:00.000Z' as Instant });
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(0);
    setTestClock({ instant: '2026-11-02T12:00:00.000Z' as Instant });
    await schedulingTestDb
      .update(assignment)
      .set({ status: 'pending' })
      .where(eq(assignment.volunteerId, assigned.volunteer.id));
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(0);
    await schedulingTestDb
      .update(assignment)
      .set({ status: 'cancelled' })
      .where(eq(assignment.volunteerId, assigned.volunteer.id));

    await schedulingTestDb
      .update(assignment)
      .set({ status: 'pending' })
      .where(eq(assignment.id, lateAssignment.id));
    setTestClock({ instant: '2026-12-26T09:00:00.000Z' as Instant });
    const snapshotsBefore = await schedulingTestDb
      .select()
      .from(scheduleLastTold);
    const rowsBefore = await outboxRows();
    const failingEnqueue = vi
      .spyOn(notifications, 'enqueue')
      .mockRejectedValueOnce(new Error('send enqueue failed'));
    await expect(
      managers.participationModules.schedulePublisher.sendScheduleUpdates(
        publishInput,
      ),
    ).rejects.toThrow('send enqueue failed');
    failingEnqueue.mockRestore();
    expect(await schedulingTestDb.select().from(scheduleLastTold)).toEqual(
      snapshotsBefore,
    );
    expect(await outboxRows()).toEqual(rowsBefore);
    const updates = await Promise.allSettled([
      managers.participationModules.schedulePublisher.sendScheduleUpdates(
        publishInput,
      ),
      managers.participationModules.schedulePublisher.sendScheduleUpdates(
        publishInput,
      ),
    ]);
    expect(
      updates.filter((result) => result.status === 'fulfilled'),
    ).toMatchObject([{ value: { notifiedCount: 2 } }]);
    expect(
      updates.filter((result) => result.status === 'rejected'),
    ).toMatchObject([{ reason: { code: 'NO_UNSENT_CHANGES' } }]);
    const updateRows = (await outboxRows()).filter(
      (row) =>
        typeof row.payload === 'object' &&
        row.payload !== null &&
        'kind' in row.payload &&
        row.payload.kind === 'schedule_updated',
    );
    expect(updateRows).toHaveLength(2);
    expect(updateRows.map((row) => row.payload)).toContainEqual(
      expect.objectContaining({
        to: { userId: assigned.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            expect.objectContaining({
              kind: 'removed',
              assignment: expect.objectContaining({
                eventTitle: 'Christmas Morning',
              }),
            }),
          ],
        }),
      }),
    );
    expect(updateRows.map((row) => row.payload)).toContainEqual(
      expect.objectContaining({
        to: { userId: unassigned.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            expect.objectContaining({
              kind: 'added',
              assignment: expect.objectContaining({
                eventTitle: 'Christmas Morning',
              }),
            }),
          ],
        }),
      }),
    );
    setTestClock({ instant: '2026-11-02T12:00:00.000Z' as Instant });
    expect(
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount,
    ).toBe(0);

    setTestClock({ instant: '2026-12-26T09:00:00.000Z' as Instant });
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    await buildDrainer(emailSender).drainOnce({ limit: 10 });
    expect(emailSender.sent).toHaveLength(4);
    expect(
      emailSender.sent.find(
        (email) =>
          email.to === 'ana@test.com' && email.kind === 'schedule.published',
      ),
    ).toMatchObject({
      kind: 'schedule.published',
      to: 'ana@test.com',
      churchTimezone: 'America/Sao_Paulo',
      actionUrl: `https://app.test/app/my-schedule?church=${ids.churchId}`,
      shifts: [
        expect.objectContaining({ roleName: 'Host' }),
        expect.objectContaining({ roleName: 'Host' }),
        expect.objectContaining({ roleName: 'Host' }),
      ],
    });
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox).toHaveLength(4);
    expect(
      inbox.find(
        (row) =>
          row.userId === assigned.volunteer.userId &&
          row.kind === 'schedule_published',
      ),
    ).toMatchObject({
      userId: assigned.volunteer.userId,
      kind: 'schedule_published',
      data: {
        cycleId,
        ministryId: ids.ministryId,
        ministryName: 'Scheduling Ministry A',
        churchTimezone: 'America/Sao_Paulo',
      },
    });

    // Rebinding an Assignment to another Shift is a removal and an addition.
    await schedulingTestDb
      .update(assignment)
      .set({
        shiftId: destination.id,
        shiftRequirementId: destinationRequirement.id,
      })
      .where(eq(assignment.id, lateAssignment.id));
    await managers.participationModules.schedulePublisher.sendScheduleUpdates(
      publishInput,
    );
    expect((await outboxRows()).map((row) => row.payload)).toContainEqual(
      expect.objectContaining({
        kind: 'schedule_updated',
        to: { userId: unassigned.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            expect.objectContaining({
              kind: 'removed',
              assignment: expect.objectContaining({
                startsAt: '2026-12-26T10:00:00.000Z',
              }),
            }),
            expect.objectContaining({
              kind: 'added',
              assignment: expect.objectContaining({
                startsAt: '2026-12-26T11:00:00.000Z',
              }),
            }),
          ],
        }),
      }),
    );

    const destinationSide = await seedRequirement({
      churchId: ids.churchId,
      participationId: otherGraph.participation.id,
      shiftId: destination.id,
      roleId: role.id,
      sectorId: sideSector.id,
      peopleNeeded: 1,
    });
    await schedulingTestDb
      .update(assignment)
      .set({ shiftRequirementId: destinationSide.id })
      .where(eq(assignment.id, lateAssignment.id));
    await managers.participationModules.schedulePublisher.sendScheduleUpdates(
      publishInput,
    );
    expect((await outboxRows()).map((row) => row.payload)).toContainEqual(
      expect.objectContaining({
        kind: 'schedule_updated',
        data: expect.objectContaining({
          changes: [
            expect.objectContaining({
              kind: 'moved',
              before: expect.objectContaining({ sectorName: 'Geral' }),
              after: expect.objectContaining({ sectorName: 'Side' }),
            }),
          ],
        }),
      }),
    );

    // A covered Swap request on the told Assignment no longer tags the removal.
    await schedulingTestDb.insert(swapRequest).values({
      churchId: ids.churchId,
      assignmentId: lateAssignment.id,
      status: 'covered',
      raisedBy: unassigned.volunteer.userId,
      closedAt: new Date('2026-12-26T09:00:01.000Z'),
    });
    await schedulingTestDb
      .update(assignment)
      .set({ status: 'cancelled' })
      .where(eq(assignment.id, lateAssignment.id));
    await managers.participationModules.schedulePublisher.sendScheduleUpdates(
      publishInput,
    );
    expect((await outboxRows()).map((row) => row.payload)).toContainEqual(
      expect.objectContaining({
        kind: 'schedule_updated',
        to: { userId: unassigned.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            expect.objectContaining({
              kind: 'removed',
              assignment: expect.objectContaining({
                sectorName: 'Side',
              }),
            }),
          ],
        }),
      }),
    );
    expect(
      JSON.stringify((await outboxRows()).map((row) => row.payload)),
    ).not.toContain('swapRequestCovered');

    // Covered before an earlier send: a later unrelated change is not tagged again.
    setTestClock({ instant: '2026-12-26T09:00:02.000Z' as Instant });
    const sentBefore = new Set((await outboxRows()).map((row) => row.id));
    await schedulingTestDb
      .update(assignment)
      .set({ status: 'pending' })
      .where(eq(assignment.id, lateAssignment.id));
    await managers.participationModules.schedulePublisher.sendScheduleUpdates(
      publishInput,
    );
    await schedulingTestDb
      .update(assignment)
      .set({ shiftRequirementId: destinationRequirement.id })
      .where(eq(assignment.id, lateAssignment.id));
    await managers.participationModules.schedulePublisher.sendScheduleUpdates(
      publishInput,
    );
    const later = (await outboxRows()).filter((row) => !sentBefore.has(row.id));
    expect(later.length).toBeGreaterThan(0);
    expect(JSON.stringify(later.map((row) => row.payload))).not.toContain(
      'swapRequestCovered',
    );
  });

  it.each([
    'event',
    'eventTimeBlock',
  ] as const)('a %s move tells Volunteers nothing until Send updates, which lists the kept Assignment as moved, the clash-withdrawn one as removed, and leaves unmoved Shifts out', async (scopeKind) => {
    const kept = await seedMember({ name: 'Ana', email: 'ana@test.com' });
    const clashing = await seedMember({
      name: 'Bruno',
      email: 'bruno@test.com',
    });
    const role = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    interface SeedBookingInput {
      participation: string;
      eventTimeBlock: string;
      volunteerId: string;
      startTime: string;
      endTime: string;
    }
    const seedBooking = async ({
      participation,
      eventTimeBlock,
      volunteerId,
      startTime,
      endTime,
    }: SeedBookingInput) => {
      const booked = await seedShift({
        churchId: ids.churchId,
        participationId: participation,
        eventTimeBlockId: eventTimeBlock,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        label: 'Shift',
      });
      const requirement = await seedRequirement({
        churchId: ids.churchId,
        participationId: participation,
        shiftId: booked.id,
        roleId: role.id,
        peopleNeeded: 1,
      });
      return buildAssignment({
        db: schedulingTestDb,
        churchId: ids.churchId,
        participationId: participation,
        shiftId: booked.id,
        shiftRequirementId: requirement.id,
        volunteerId,
        roleId: role.id,
        status: 'pending',
      });
    };
    // A block move leaves this other block's Shift alone (same times).
    const stayingBlock = await buildEventTimeBlock({
      db: schedulingTestDb,
      churchId: ids.churchId,
      eventId,
      start: parseInstant({ value: '2026-12-25T03:00:00.000Z' }),
      end: parseInstant({ value: '2026-12-25T03:30:00.000Z' }),
    });
    const staying = await seedMember({
      name: 'Carla',
      email: 'carla@test.com',
    });
    await seedBooking({
      participation: participationId,
      eventTimeBlock: stayingBlock.id,
      volunteerId: staying.volunteer.id,
      startTime: '2026-12-25T03:00:00.000Z',
      endTime: '2026-12-25T03:30:00.000Z',
    });
    // The Vigil (25 Dec 02:30–04:00 UTC) moves by +31h to 26 Dec 09:30–11:00.
    await seedBooking({
      participation: participationId,
      eventTimeBlock: eventTimeBlockId,
      volunteerId: kept.volunteer.id,
      startTime: '2026-12-25T02:30:00.000Z',
      endTime: '2026-12-25T03:15:00.000Z',
    });
    const withdrawn = await seedBooking({
      participation: participationId,
      eventTimeBlock: eventTimeBlockId,
      volunteerId: clashing.volunteer.id,
      startTime: '2026-12-25T03:15:00.000Z',
      endTime: '2026-12-25T04:00:00.000Z',
    });
    // Bruno also serves Christmas Morning 10:00–11:00, overlapping 10:15–11:00.
    const morning = await createSchedulingPhase3EventGraph({
      churchId: ids.churchId,
      cycleId,
      ministryId: ids.ministryId,
      title: 'Christmas Morning',
      start: new Date('2026-12-26T10:00:00.000Z'),
      end: new Date('2026-12-26T11:00:00.000Z'),
      status: 'scheduled',
    });
    await seedBooking({
      participation: morning.participation.id,
      eventTimeBlock: morning.eventTimeBlock.id,
      volunteerId: clashing.volunteer.id,
      startTime: '2026-12-26T10:00:00.000Z',
      endTime: '2026-12-26T11:00:00.000Z',
    });
    await schedulingTestDb
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.ministryId, ids.ministryId));
    const managers = createSchedulingManagers({ notifications });
    const publishInput = {
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      ministryId: MinistryId.from(ids.ministryId),
      userId: UserId.from(ids.adminUserId),
      confirmBelowFull: true,
    };
    await managers.participationModules.schedulePublisher.publishCycle(
      publishInput,
    );
    const snapshotsBefore = await schedulingTestDb
      .select()
      .from(scheduleLastTold);
    const rowsBefore = await outboxRows();
    const planning = buildPlanningManager();

    const moved = await planning.confirmMove({
      modulesOn: ['scheduling'],
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      eventId: EventId.from(eventId),
      scope:
        scopeKind === 'event'
          ? { kind: 'event' }
          : {
              kind: 'eventTimeBlock',
              eventTimeBlockId: EventTimeBlockId.from(eventTimeBlockId),
            },
      start: new Date('2026-12-26T09:30:00.000Z'),
      actingUserId: UserId.from(ids.adminUserId),
    });

    expect(moved.withdrawn.map(({ assignmentId }) => assignmentId)).toEqual([
      withdrawn.id,
    ]);
    // The withdrawal's audit outlives the hard-deleted Assignment.
    expect(
      await schedulingTestDb
        .select()
        .from(assignmentAudit)
        .where(eq(assignmentAudit.assignmentId, withdrawn.id)),
    ).toMatchObject([{ action: 'deleted', actorId: ids.adminUserId }]);
    // The move keeps the last-told snapshots and queues only the leader's N10.
    expect(await schedulingTestDb.select().from(scheduleLastTold)).toEqual(
      snapshotsBefore,
    );
    const beforeIds = new Set(rowsBefore.map(({ id }) => id));
    const queuedByMove = (await outboxRows()).filter(
      ({ id }) => !beforeIds.has(id),
    );
    expect(queuedByMove.map(({ payload }) => payload)).toEqual([
      expect.objectContaining({
        kind: 'event_changed',
        to: expect.objectContaining({ userId: ids.adminUserId }),
      }),
    ]);

    await managers.participationModules.schedulePublisher.sendScheduleUpdates(
      publishInput,
    );
    const updates = (await outboxRows())
      .map((row) => row.payload)
      .filter(
        (payload) =>
          typeof payload === 'object' &&
          payload !== null &&
          'kind' in payload &&
          payload.kind === 'schedule_updated',
      );
    // A block move stretches the Event, yet Carla's own Shift in the staying
    // block is unchanged, so only the whole-Event move tells her.
    const toCarla = {
      userId: staying.volunteer.userId,
      churchId: ids.churchId,
    };
    if (scopeKind === 'event') {
      expect(updates).toHaveLength(3);
      expect(updates).toContainEqual(
        expect.objectContaining({
          to: toCarla,
          data: expect.objectContaining({
            changes: [
              expect.objectContaining({
                kind: 'moved',
                before: expect.objectContaining({
                  startsAt: '2026-12-25T03:00:00.000Z',
                }),
                after: expect.objectContaining({
                  startsAt: '2026-12-26T10:00:00.000Z',
                }),
              }),
            ],
          }),
        }),
      );
    } else {
      expect(updates).toHaveLength(2);
      expect(updates).not.toContainEqual(
        expect.objectContaining({ to: toCarla }),
      );
    }
    expect(updates).toContainEqual(
      expect.objectContaining({
        to: { userId: kept.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            expect.objectContaining({
              kind: 'moved',
              before: expect.objectContaining({
                startsAt: '2026-12-25T02:30:00.000Z',
              }),
              after: expect.objectContaining({
                startsAt: '2026-12-26T09:30:00.000Z',
              }),
            }),
          ],
        }),
      }),
    );
    expect(updates).toContainEqual(
      expect.objectContaining({
        to: { userId: clashing.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            expect.objectContaining({
              kind: 'removed',
              assignment: expect.objectContaining({
                startsAt: '2026-12-25T03:15:00.000Z',
              }),
            }),
          ],
        }),
      }),
    );
  });

  it('an edit of a running Event tells Volunteers through Send updates only: the kept upcoming Assignment as moved, the clash-withdrawn one as removed, and nothing for a started Shift', async () => {
    const role = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    interface SeedBookingInput {
      participation: string;
      eventTimeBlock: string;
      volunteerId: string;
      startTime: string;
      endTime: string;
    }
    const seedBooking = async ({
      participation,
      eventTimeBlock,
      volunteerId,
      startTime,
      endTime,
    }: SeedBookingInput) => {
      const booked = await seedShift({
        churchId: ids.churchId,
        participationId: participation,
        eventTimeBlockId: eventTimeBlock,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        label: 'Shift',
      });
      const requirement = await seedRequirement({
        churchId: ids.churchId,
        participationId: participation,
        shiftId: booked.id,
        roleId: role.id,
        peopleNeeded: 1,
      });
      return buildAssignment({
        db: schedulingTestDb,
        churchId: ids.churchId,
        participationId: participation,
        shiftId: booked.id,
        shiftRequirementId: requirement.id,
        volunteerId,
        roleId: role.id,
        status: 'pending',
      });
    };
    const started = await seedMember({ name: 'Ana', email: 'ana@test.com' });
    const kept = await seedMember({ name: 'Bruno', email: 'bruno@test.com' });
    const clashing = await seedMember({
      name: 'Carla',
      email: 'carla@test.com',
    });
    // The Vigil block 02:30–04:00 UTC; Ana's Shift starts before the edit.
    for (const [volunteerId, startTime, endTime] of [
      [
        started.volunteer.id,
        '2026-12-25T02:30:00.000Z',
        '2026-12-25T03:15:00.000Z',
      ],
      [
        kept.volunteer.id,
        '2026-12-25T03:15:00.000Z',
        '2026-12-25T04:00:00.000Z',
      ],
      [
        clashing.volunteer.id,
        '2026-12-25T03:15:00.000Z',
        '2026-12-25T04:00:00.000Z',
      ],
    ] as const) {
      await seedBooking({
        participation: participationId,
        eventTimeBlock: eventTimeBlockId,
        volunteerId,
        startTime,
        endTime,
      });
    }
    // Carla also serves the Dawn 04:30–05:30, which the stretched Vigil reaches.
    const dawn = await createSchedulingPhase3EventGraph({
      churchId: ids.churchId,
      cycleId,
      ministryId: ids.ministryId,
      title: 'Dawn',
      start: new Date('2026-12-25T04:30:00.000Z'),
      end: new Date('2026-12-25T05:30:00.000Z'),
      status: 'scheduled',
    });
    await seedBooking({
      participation: dawn.participation.id,
      eventTimeBlock: dawn.eventTimeBlock.id,
      volunteerId: clashing.volunteer.id,
      startTime: '2026-12-25T04:30:00.000Z',
      endTime: '2026-12-25T05:30:00.000Z',
    });
    await schedulingTestDb
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.ministryId, ids.ministryId));
    const managers = createSchedulingManagers({ notifications });
    const publishInput = {
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      ministryId: MinistryId.from(ids.ministryId),
      userId: UserId.from(ids.adminUserId),
      confirmBelowFull: true,
    };
    await managers.participationModules.schedulePublisher.publishCycle(
      publishInput,
    );
    const rowsBefore = await outboxRows();
    setTestClock({ instant: '2026-12-25T03:00:00.000Z' as Instant });

    // 02:30–04:00 → 02:30–05:00 at 03:00: the rest of the block, 03:00–04:00,
    // becomes 03:00–05:00, so each upcoming Shift keeps its share of it.
    const edited = await buildPlanningManager().confirmEdit({
      modulesOn: ['scheduling'],
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      eventId: EventId.from(eventId),
      start: new Date('2026-12-25T02:30:00.000Z'),
      end: new Date('2026-12-25T05:00:00.000Z'),
      eventTimeBlocks: [
        {
          id: EventTimeBlockId.from(eventTimeBlockId),
          label: 'Vigil',
          startTime: new Date('2026-12-25T02:30:00.000Z'),
          endTime: new Date('2026-12-25T05:00:00.000Z'),
        },
      ],
      actingUserId: UserId.from(ids.adminUserId),
    });

    expect(edited.withdrawn.map(({ volunteerId }) => volunteerId)).toEqual([
      clashing.volunteer.id,
    ]);
    const beforeIds = new Set(rowsBefore.map(({ id }) => id));
    const queuedByEdit = (await outboxRows()).filter(
      ({ id }) => !beforeIds.has(id),
    );
    expect(queuedByEdit.map(({ payload }) => payload)).toEqual([
      expect.objectContaining({
        kind: 'event_changed',
        to: expect.objectContaining({ userId: ids.adminUserId }),
      }),
    ]);

    await managers.participationModules.schedulePublisher.sendScheduleUpdates(
      publishInput,
    );
    const updates = (await outboxRows())
      .map((row) => row.payload)
      .filter(
        (payload) =>
          typeof payload === 'object' &&
          payload !== null &&
          'kind' in payload &&
          payload.kind === 'schedule_updated',
      );
    expect(updates).toHaveLength(2);
    expect(updates).toContainEqual(
      expect.objectContaining({
        to: { userId: kept.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            expect.objectContaining({
              kind: 'moved',
              before: expect.objectContaining({
                startsAt: '2026-12-25T03:15:00.000Z',
                endsAt: '2026-12-25T04:00:00.000Z',
              }),
              after: expect.objectContaining({
                startsAt: '2026-12-25T03:30:00.000Z',
                endsAt: '2026-12-25T05:00:00.000Z',
              }),
            }),
          ],
        }),
      }),
    );
    expect(updates).toContainEqual(
      expect.objectContaining({
        to: { userId: clashing.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            expect.objectContaining({
              kind: 'removed',
              assignment: expect.objectContaining({
                startsAt: '2026-12-25T03:15:00.000Z',
              }),
            }),
          ],
        }),
      }),
    );
  });

  it('a published Schedule prepares and assigns an Event added to its Open Cycle, and tells the never-told Volunteer at once by schedule published', async () => {
    const role = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    const told = await seedMember({ name: 'Ana', email: 'ana@test.com' });
    await seedInclusion({
      churchId: ids.churchId,
      participationId,
      eventTimeBlockId,
    });
    const vigilShift = await seedShift({
      churchId: ids.churchId,
      participationId,
      eventTimeBlockId,
      startTime: new Date('2026-12-25T02:30:00.000Z'),
      endTime: new Date('2026-12-25T04:00:00.000Z'),
      label: 'Vigil',
    });
    const vigilRequirement = await seedRequirement({
      churchId: ids.churchId,
      participationId,
      shiftId: vigilShift.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    await buildAssignment({
      db: schedulingTestDb,
      churchId: ids.churchId,
      participationId,
      shiftId: vigilShift.id,
      shiftRequirementId: vigilRequirement.id,
      volunteerId: told.volunteer.id,
      roleId: role.id,
      status: 'pending',
    });
    await schedulingTestDb
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.id, participationId));
    const managers = createSchedulingManagers({ notifications });
    const publishInput = {
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      ministryId: MinistryId.from(ids.ministryId),
      userId: UserId.from(ids.adminUserId),
      confirmBelowFull: true,
    };
    await managers.participationModules.schedulePublisher.publishCycle(
      publishInput,
    );

    const added = await buildPlanningManager().createEvent({
      churchId: ChurchId.from(ids.churchId),
      actingUserId: UserId.from(ids.adminUserId),
      cycleId: CycleId.from(cycleId),
      title: 'Christmas Morning',
      start: new Date('2026-12-26T10:00:00.000Z'),
      end: new Date('2026-12-26T11:00:00.000Z'),
      eventTimeBlocks: [
        {
          label: 'Morning',
          startTime: new Date('2026-12-26T10:00:00.000Z'),
          endTime: new Date('2026-12-26T11:00:00.000Z'),
        },
      ],
    });
    const [addedBlock] = added.eventTimeBlocks;
    const [scaffold] = await schedulingTestDb
      .select()
      .from(ministryParticipation)
      .where(eq(ministryParticipation.eventId, added.event.id));
    const sector = await buildSector({
      db: schedulingTestDb,
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Hall',
    });
    await managers.participationModules.prepareManager.savePreparation({
      churchId: ChurchId.from(ids.churchId),
      participationId: MinistryParticipationId.from(scaffold?.id ?? ''),
      eventTimeBlockId: EventTimeBlockId.from(addedBlock?.id ?? ''),
      serves: true,
      shiftSplit: { kind: 'equal-n', n: 1 },
      headcounts: [
        {
          shiftIndex: 0,
          sectorId: SectorId.from(sector.id),
          roleId: RoleId.from(role.id),
          peopleNeeded: 1,
        },
      ],
    });
    const [addedRequirement] = await schedulingTestDb
      .select()
      .from(shiftRequirement)
      .where(eq(shiftRequirement.participationId, scaffold?.id ?? ''));
    const newcomer = await seedMember({
      name: 'Bruno',
      email: 'bruno@test.com',
    });
    await seedRoleQualification({
      churchId: ids.churchId,
      membershipId: newcomer.membership.id,
      roleId: role.id,
    });
    await managers.assignmentManager.createParticipationAssignment({
      churchId: ChurchId.from(ids.churchId),
      shiftId: ShiftId.from(addedRequirement?.shiftId ?? ''),
      volunteerId: VolunteerId.from(newcomer.volunteer.id),
      actorId: UserId.from(ids.adminUserId),
      shiftRequirementId: ShiftRequirementId.from({
        raw: addedRequirement?.id ?? '',
      }),
    });

    // #1423: their first Assignment after publishing tells them at once, so
    // Send updates has nothing left for them.
    expect(
      (await outboxRows())
        .map((row) => row.payload)
        .filter(
          (payload) =>
            (payload as { to: { userId: string } }).to.userId ===
            newcomer.volunteer.userId,
        ),
    ).toEqual([
      expect.objectContaining({
        kind: 'schedule_published',
        data: expect.objectContaining({
          shifts: [
            expect.objectContaining({
              eventTitle: 'Christmas Morning',
              startsAt: '2026-12-26T10:00:00.000Z',
            }),
          ],
        }),
      }),
    ]);
    await expect(
      managers.participationModules.schedulePublisher.sendScheduleUpdates(
        publishInput,
      ),
    ).rejects.toMatchObject({ code: 'NO_UNSENT_CHANGES' });
  });

  it('Send updates after an Event cancellation tells nothing about it, neither a removal nor a covered tag, and keeps genuine changes', async () => {
    const ana = await seedMember({ name: 'Ana', email: 'ana@test.com' });
    const carla = await seedMember({ name: 'Carla', email: 'carla@test.com' });
    const role = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    interface BookInput {
      participation: string;
      eventTimeBlock: string;
      volunteerId: string;
      startTime: string;
      endTime: string;
    }
    const book = async ({
      participation,
      eventTimeBlock,
      volunteerId,
      startTime,
      endTime,
    }: BookInput) => {
      const booked = await seedShift({
        churchId: ids.churchId,
        participationId: participation,
        eventTimeBlockId: eventTimeBlock,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        label: 'Shift',
      });
      const requirement = await seedRequirement({
        churchId: ids.churchId,
        participationId: participation,
        shiftId: booked.id,
        roleId: role.id,
        peopleNeeded: 1,
      });
      return buildAssignment({
        db: schedulingTestDb,
        churchId: ids.churchId,
        participationId: participation,
        shiftId: booked.id,
        shiftRequirementId: requirement.id,
        volunteerId,
        roleId: role.id,
        status: 'pending',
      });
    };
    const vigil = await book({
      participation: participationId,
      eventTimeBlock: eventTimeBlockId,
      volunteerId: ana.volunteer.id,
      startTime: '2026-12-25T02:30:00.000Z',
      endTime: '2026-12-25T04:00:00.000Z',
    });
    const morning = await createSchedulingPhase3EventGraph({
      churchId: ids.churchId,
      cycleId,
      ministryId: ids.ministryId,
      title: 'Christmas Morning',
      start: new Date('2026-12-26T10:00:00.000Z'),
      end: new Date('2026-12-26T12:00:00.000Z'),
      status: 'scheduled',
    });
    await book({
      participation: morning.participation.id,
      eventTimeBlock: morning.eventTimeBlock.id,
      volunteerId: carla.volunteer.id,
      startTime: '2026-12-26T10:00:00.000Z',
      endTime: '2026-12-26T11:00:00.000Z',
    });
    await schedulingTestDb
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.ministryId, ids.ministryId));
    const managers = createSchedulingManagers({ notifications });
    const publishInput = {
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      ministryId: MinistryId.from(ids.ministryId),
      userId: UserId.from(ids.adminUserId),
      confirmBelowFull: true,
    };
    await managers.participationModules.schedulePublisher.publishCycle(
      publishInput,
    );
    await schedulingTestDb.insert(swapRequest).values({
      churchId: ids.churchId,
      assignmentId: vigil.id,
      status: 'open',
      raisedBy: ana.volunteer.userId,
    });
    // A genuine change since the send: Carla gains a second Shift.
    await book({
      participation: morning.participation.id,
      eventTimeBlock: morning.eventTimeBlock.id,
      volunteerId: carla.volunteer.id,
      startTime: '2026-12-26T11:00:00.000Z',
      endTime: '2026-12-26T12:00:00.000Z',
    });

    await buildPlanningManager().confirmCancellation({
      modulesOn: ['scheduling'],
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      eventId: EventId.from(eventId),
      scope: { kind: 'event' },
      actingUserId: UserId.from(ids.adminUserId),
    });
    const before = new Set((await outboxRows()).map(({ id }) => id));
    await managers.participationModules.schedulePublisher.sendScheduleUpdates(
      publishInput,
    );

    const sent = (await outboxRows())
      .filter(({ id }) => !before.has(id))
      .map(({ payload }) => payload);
    expect(sent).toEqual([
      expect.objectContaining({
        kind: 'schedule_updated',
        to: { userId: carla.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            expect.objectContaining({
              kind: 'added',
              assignment: expect.objectContaining({
                startsAt: '2026-12-26T11:00:00.000Z',
              }),
            }),
          ],
        }),
      }),
    ]);
    expect(JSON.stringify(sent)).not.toContain('swapRequestCovered');
    // Ana heard of it once, through N9 at cancellation.
    const toAna = (await outboxRows())
      .map(({ payload }) => payload as { kind: string; to: { userId: string } })
      .filter(({ to }) => to.userId === ana.volunteer.userId);
    expect(toAna.map(({ kind }) => kind)).toEqual([
      'schedule_published',
      'event_cancelled',
    ]);
  });

  it('Send updates leaves out the board edits that covered a Swap request, for the requester and the new person, and keeps their other changes', async () => {
    const ana = await seedMember({ name: 'Ana', email: 'ana@test.com' });
    const bruno = await seedMember({ name: 'Bruno', email: 'bruno@test.com' });
    const carla = await seedMember({ name: 'Carla', email: 'carla@test.com' });
    const role = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    await seedRoleQualification({
      churchId: ids.churchId,
      membershipId: bruno.membership.id,
      roleId: role.id,
    });
    interface BookInput {
      participation: string;
      eventTimeBlock: string;
      volunteerId: string;
      startTime: string;
      endTime: string;
    }
    const book = async ({
      participation,
      eventTimeBlock,
      volunteerId,
      startTime,
      endTime,
    }: BookInput) => {
      const booked = await seedShift({
        churchId: ids.churchId,
        participationId: participation,
        eventTimeBlockId: eventTimeBlock,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        label: 'Shift',
      });
      const requirement = await seedRequirement({
        churchId: ids.churchId,
        participationId: participation,
        shiftId: booked.id,
        roleId: role.id,
        peopleNeeded: 1,
      });
      return buildAssignment({
        db: schedulingTestDb,
        churchId: ids.churchId,
        participationId: participation,
        shiftId: booked.id,
        shiftRequirementId: requirement.id,
        volunteerId,
        roleId: role.id,
        status: 'pending',
      });
    };
    const anaVigil = await book({
      participation: participationId,
      eventTimeBlock: eventTimeBlockId,
      volunteerId: ana.volunteer.id,
      startTime: '2026-12-25T02:30:00.000Z',
      endTime: '2026-12-25T03:15:00.000Z',
    });
    const carlaVigil = await book({
      participation: participationId,
      eventTimeBlock: eventTimeBlockId,
      volunteerId: carla.volunteer.id,
      startTime: '2026-12-25T03:15:00.000Z',
      endTime: '2026-12-25T04:00:00.000Z',
    });
    const morning = await createSchedulingPhase3EventGraph({
      churchId: ids.churchId,
      cycleId,
      ministryId: ids.ministryId,
      title: 'Christmas Morning',
      start: new Date('2026-12-26T10:00:00.000Z'),
      end: new Date('2026-12-26T12:00:00.000Z'),
      status: 'scheduled',
    });
    await schedulingTestDb
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.ministryId, ids.ministryId));
    const managers = createSchedulingManagers({ notifications });
    const publishInput = {
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      ministryId: MinistryId.from(ids.ministryId),
      userId: UserId.from(ids.adminUserId),
      confirmBelowFull: true,
    };
    await managers.participationModules.schedulePublisher.publishCycle(
      publishInput,
    );
    for (const [told, requester] of [
      [anaVigil, ana],
      [carlaVigil, carla],
    ] as const) {
      await schedulingTestDb.insert(swapRequest).values({
        churchId: ids.churchId,
        assignmentId: told.id,
        status: 'open',
        raisedBy: requester.volunteer.userId,
      });
    }
    // Genuine changes since the send: Ana and Bruno each gain a morning Shift.
    await book({
      participation: morning.participation.id,
      eventTimeBlock: morning.eventTimeBlock.id,
      volunteerId: ana.volunteer.id,
      startTime: '2026-12-26T10:00:00.000Z',
      endTime: '2026-12-26T11:00:00.000Z',
    });
    await book({
      participation: morning.participation.id,
      eventTimeBlock: morning.eventTimeBlock.id,
      volunteerId: bruno.volunteer.id,
      startTime: '2026-12-26T11:00:00.000Z',
      endTime: '2026-12-26T12:00:00.000Z',
    });

    // The board's own menus: Bruno takes Ana's spot, Carla's is removed.
    await managers.assignmentManager.reassignParticipationAssignment({
      churchId: ChurchId.from(ids.churchId),
      assignmentId: AssignmentId.from(anaVigil.id),
      volunteerId: VolunteerId.from(bruno.volunteer.id),
      actorId: UserId.from(ids.adminUserId),
    } as never);
    await managers.assignmentManager.deleteAssignment({
      churchId: ChurchId.from(ids.churchId),
      assignmentId: AssignmentId.from(carlaVigil.id),
      actorId: UserId.from(ids.adminUserId),
    });
    const before = new Set((await outboxRows()).map(({ id }) => id));
    await managers.participationModules.schedulePublisher.sendScheduleUpdates(
      publishInput,
    );

    const sent = (await outboxRows())
      .filter(({ id }) => !before.has(id))
      .map(({ payload }) => payload);
    const addedAt = (userId: string, startsAt: string) => ({
      kind: 'schedule_updated',
      to: { userId, churchId: ids.churchId },
      data: expect.objectContaining({
        changes: [
          {
            kind: 'added',
            assignment: expect.objectContaining({
              eventTitle: 'Christmas Morning',
              startsAt,
            }),
          },
        ],
      }),
    });
    expect(sent).toHaveLength(2);
    expect(sent).toEqual(
      expect.arrayContaining([
        addedAt(ana.volunteer.userId, '2026-12-26T10:00:00.000Z'),
        addedAt(bruno.volunteer.userId, '2026-12-26T11:00:00.000Z'),
      ]),
    );
    expect(JSON.stringify(sent)).not.toContain('swapRequestCovered');
    const kindsTo = async (userId: string) =>
      (await outboxRows())
        .map(
          ({ payload }) => payload as { kind: string; to: { userId: string } },
        )
        .filter(({ to }) => to.userId === userId)
        .map(({ kind }) => kind);
    expect(await kindsTo(ana.volunteer.userId)).toEqual([
      'schedule_published',
      'swap_request_covered',
      'schedule_updated',
    ]);
    expect(await kindsTo(bruno.volunteer.userId)).toEqual([
      'swap_request_placed',
      'schedule_updated',
    ]);
    expect(await kindsTo(carla.volunteer.userId)).toEqual([
      'schedule_published',
      'swap_request_covered',
    ]);
  });

  it('Send updates leaves out the balloon covers, for the requester and the new person, and keeps their other changes', async () => {
    const ana = await seedMember({ name: 'Ana', email: 'ana@test.com' });
    const bruno = await seedMember({ name: 'Bruno', email: 'bruno@test.com' });
    const carla = await seedMember({ name: 'Carla', email: 'carla@test.com' });
    const role = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    await seedRoleQualification({
      churchId: ids.churchId,
      membershipId: bruno.membership.id,
      roleId: role.id,
    });
    interface BookInput {
      participation: string;
      eventTimeBlock: string;
      volunteerId: string;
      startTime: string;
      endTime: string;
    }
    const book = async ({
      participation,
      eventTimeBlock,
      volunteerId,
      startTime,
      endTime,
    }: BookInput) => {
      const booked = await seedShift({
        churchId: ids.churchId,
        participationId: participation,
        eventTimeBlockId: eventTimeBlock,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        label: 'Shift',
      });
      const requirement = await seedRequirement({
        churchId: ids.churchId,
        participationId: participation,
        shiftId: booked.id,
        roleId: role.id,
        peopleNeeded: 1,
      });
      return buildAssignment({
        db: schedulingTestDb,
        churchId: ids.churchId,
        participationId: participation,
        shiftId: booked.id,
        shiftRequirementId: requirement.id,
        volunteerId,
        roleId: role.id,
        status: 'pending',
      });
    };
    const vigil = (volunteerId: string, startTime: string, endTime: string) =>
      book({
        participation: participationId,
        eventTimeBlock: eventTimeBlockId,
        volunteerId,
        startTime,
        endTime,
      });
    const anaVigil = await vigil(
      ana.volunteer.id,
      '2026-12-25T02:30:00.000Z',
      '2026-12-25T03:15:00.000Z',
    );
    const carlaVigil = await vigil(
      carla.volunteer.id,
      '2026-12-25T03:15:00.000Z',
      '2026-12-25T04:00:00.000Z',
    );
    const morning = await createSchedulingPhase3EventGraph({
      churchId: ids.churchId,
      cycleId,
      ministryId: ids.ministryId,
      title: 'Christmas Morning',
      start: new Date('2026-12-26T10:00:00.000Z'),
      end: new Date('2026-12-26T12:00:00.000Z'),
      status: 'scheduled',
    });
    await schedulingTestDb
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.ministryId, ids.ministryId));
    const managers = createSchedulingManagers({ notifications });
    const publishInput = {
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      ministryId: MinistryId.from(ids.ministryId),
      userId: UserId.from(ids.adminUserId),
      confirmBelowFull: true,
    };
    await managers.participationModules.schedulePublisher.publishCycle(
      publishInput,
    );
    const requests: string[] = [];
    for (const [told, requester] of [
      [anaVigil, ana],
      [carlaVigil, carla],
    ] as const) {
      const [row] = await schedulingTestDb
        .insert(swapRequest)
        .values({
          churchId: ids.churchId,
          assignmentId: told.id,
          status: 'open',
          note: 'Não vou conseguir ir',
          raisedBy: requester.volunteer.userId,
        })
        .returning();
      requests.push(row?.id as string);
    }
    // Genuine changes since the send: Ana and Bruno each gain a morning Shift.
    for (const [volunteer, startTime, endTime] of [
      [ana, '2026-12-26T10:00:00.000Z', '2026-12-26T11:00:00.000Z'],
      [bruno, '2026-12-26T11:00:00.000Z', '2026-12-26T12:00:00.000Z'],
    ] as const)
      await book({
        participation: morning.participation.id,
        eventTimeBlock: morning.eventTimeBlock.id,
        volunteerId: volunteer.volunteer.id,
        startTime,
        endTime,
      });

    // The balloon: Trocar puts Bruno in Ana's spot; Só tirar leaves Carla's open.
    const swaps = buildDrizzleSwapRequestManager({
      db: schedulingTestDb,
      notifications,
    });
    const cover = {
      churchId: ChurchId.from(ids.churchId),
      userId: UserId.from(ids.adminUserId),
      ministryId: MinistryId.from(ids.ministryId),
    };
    await swaps.cover({
      ...cover,
      swapRequestId: SwapRequestId.from(requests[0] as string),
      replacementVolunteerId: VolunteerId.from(bruno.volunteer.id),
    });
    await swaps.cover({
      ...cover,
      swapRequestId: SwapRequestId.from(requests[1] as string),
    });
    const before = new Set((await outboxRows()).map(({ id }) => id));
    await managers.participationModules.schedulePublisher.sendScheduleUpdates(
      publishInput,
    );

    const sent = (await outboxRows())
      .filter(({ id }) => !before.has(id))
      .map(({ payload }) => payload);
    const addedAt = (userId: string, startsAt: string) => ({
      kind: 'schedule_updated',
      to: { userId, churchId: ids.churchId },
      data: expect.objectContaining({
        changes: [
          {
            kind: 'added',
            assignment: expect.objectContaining({
              eventTitle: 'Christmas Morning',
              startsAt,
            }),
          },
        ],
      }),
    });
    expect(sent).toHaveLength(2);
    expect(sent).toEqual(
      expect.arrayContaining([
        addedAt(ana.volunteer.userId, '2026-12-26T10:00:00.000Z'),
        addedAt(bruno.volunteer.userId, '2026-12-26T11:00:00.000Z'),
      ]),
    );
    expect(JSON.stringify(sent)).not.toContain('swapRequestCovered');
  });

  it('Send updates after one EventTimeBlock cancellation tells nothing about it and keeps the sibling genuine change', async () => {
    const ana = await seedMember({ name: 'Ana', email: 'ana@test.com' });
    const carla = await seedMember({ name: 'Carla', email: 'carla@test.com' });
    const role = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    const sibling = await buildEventTimeBlock({
      db: schedulingTestDb,
      churchId: ids.churchId,
      eventId,
      start: parseInstant({ value: '2026-12-25T04:00:00.000Z' }),
      end: parseInstant({ value: '2026-12-25T06:00:00.000Z' }),
      label: 'Sibling',
    });
    const book = async (block: string, volunteerId: string, hour: number) => {
      const booked = await seedShift({
        churchId: ids.churchId,
        participationId,
        eventTimeBlockId: block,
        startTime: new Date(`2026-12-25T0${hour}:00:00.000Z`),
        endTime: new Date(`2026-12-25T0${hour + 1}:00:00.000Z`),
        label: 'Shift',
      });
      const requirement = await seedRequirement({
        churchId: ids.churchId,
        participationId,
        shiftId: booked.id,
        roleId: role.id,
        peopleNeeded: 1,
      });
      return buildAssignment({
        db: schedulingTestDb,
        churchId: ids.churchId,
        participationId,
        shiftId: booked.id,
        shiftRequirementId: requirement.id,
        volunteerId,
        roleId: role.id,
        status: 'pending',
      });
    };
    const cancelled = await book(eventTimeBlockId, ana.volunteer.id, 3);
    await book(sibling.id, carla.volunteer.id, 4);
    await schedulingTestDb
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.ministryId, ids.ministryId));
    const managers = createSchedulingManagers({ notifications });
    const publishInput = {
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      ministryId: MinistryId.from(ids.ministryId),
      userId: UserId.from(ids.adminUserId),
      confirmBelowFull: true,
    };
    await managers.participationModules.schedulePublisher.publishCycle(
      publishInput,
    );
    await schedulingTestDb.insert(swapRequest).values({
      churchId: ids.churchId,
      assignmentId: cancelled.id,
      status: 'open',
      raisedBy: ana.volunteer.userId,
    });
    // A genuine change since the send: Carla gains a second Shift on the sibling.
    await book(sibling.id, carla.volunteer.id, 5);

    await buildPlanningManager().confirmCancellation({
      modulesOn: ['scheduling'],
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      eventId: EventId.from(eventId),
      scope: {
        kind: 'eventTimeBlock',
        eventTimeBlockId: EventTimeBlockId.from(eventTimeBlockId),
      },
      actingUserId: UserId.from(ids.adminUserId),
    });
    const before = new Set((await outboxRows()).map(({ id }) => id));
    await managers.participationModules.schedulePublisher.sendScheduleUpdates(
      publishInput,
    );

    const sent = (await outboxRows())
      .filter(({ id }) => !before.has(id))
      .map(({ payload }) => payload);
    expect(sent).toEqual([
      expect.objectContaining({
        kind: 'schedule_updated',
        to: { userId: carla.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            expect.objectContaining({
              kind: 'added',
              assignment: expect.objectContaining({
                startsAt: '2026-12-25T05:00:00.000Z',
              }),
            }),
          ],
        }),
      }),
    ]);
    expect(JSON.stringify(sent)).not.toContain('swapRequestCovered');
  });

  it('Send updates tells no removal for a told Assignment removed before its EventTimeBlock was cancelled', async () => {
    const ana = await seedMember({ name: 'Ana', email: 'ana@test.com' });
    const carla = await seedMember({ name: 'Carla', email: 'carla@test.com' });
    const role = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    const sibling = await buildEventTimeBlock({
      db: schedulingTestDb,
      churchId: ids.churchId,
      eventId,
      start: parseInstant({ value: '2026-12-25T04:00:00.000Z' }),
      end: parseInstant({ value: '2026-12-25T06:00:00.000Z' }),
      label: 'Sibling',
    });
    const book = async (block: string, volunteerId: string, hour: number) => {
      const booked = await seedShift({
        churchId: ids.churchId,
        participationId,
        eventTimeBlockId: block,
        startTime: new Date(`2026-12-25T0${hour}:00:00.000Z`),
        endTime: new Date(`2026-12-25T0${hour + 1}:00:00.000Z`),
        label: 'Shift',
      });
      const requirement = await seedRequirement({
        churchId: ids.churchId,
        participationId,
        shiftId: booked.id,
        roleId: role.id,
        peopleNeeded: 1,
      });
      return buildAssignment({
        db: schedulingTestDb,
        churchId: ids.churchId,
        participationId,
        shiftId: booked.id,
        shiftRequirementId: requirement.id,
        volunteerId,
        roleId: role.id,
        status: 'pending',
      });
    };
    const removed = await book(eventTimeBlockId, ana.volunteer.id, 3);
    await book(sibling.id, carla.volunteer.id, 4);
    await schedulingTestDb
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.ministryId, ids.ministryId));
    const managers = createSchedulingManagers({ notifications });
    const publishInput = {
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      ministryId: MinistryId.from(ids.ministryId),
      userId: UserId.from(ids.adminUserId),
      confirmBelowFull: true,
    };
    await managers.participationModules.schedulePublisher.publishCycle(
      publishInput,
    );
    // The leader removes Ana's told Assignment; her last-told row keeps it.
    await managers.assignmentManager.deleteAssignment({
      churchId: ChurchId.from(ids.churchId),
      assignmentId: AssignmentId.from(removed.id),
      actorId: UserId.from(ids.adminUserId),
    });
    await book(sibling.id, carla.volunteer.id, 5);

    await buildPlanningManager().confirmCancellation({
      modulesOn: ['scheduling'],
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      eventId: EventId.from(eventId),
      scope: {
        kind: 'eventTimeBlock',
        eventTimeBlockId: EventTimeBlockId.from(eventTimeBlockId),
      },
      actingUserId: UserId.from(ids.adminUserId),
    });
    const before = new Set((await outboxRows()).map(({ id }) => id));
    await managers.participationModules.schedulePublisher.sendScheduleUpdates(
      publishInput,
    );

    const sent = (await outboxRows())
      .filter(({ id }) => !before.has(id))
      .map(
        ({ payload }) => payload as { kind: string; to: { userId: string } },
      );
    expect(sent.map(({ kind, to }) => [kind, to.userId])).toEqual([
      ['schedule_updated', carla.volunteer.userId],
    ]);
  });

  it('rolls back publication and snapshots when notification enqueue fails', async () => {
    const assigned = await seedMember({
      name: 'Ana',
      email: 'rollback@test.com',
    });
    const role = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    const shift = await seedShift({
      churchId: ids.churchId,
      participationId,
      eventTimeBlockId,
      label: 'Evening',
      startTime: new Date('2026-12-25T02:30:00.000Z'),
      endTime: new Date('2026-12-25T03:15:00.000Z'),
    });
    const requirement = await seedRequirement({
      churchId: ids.churchId,
      participationId,
      shiftId: shift.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    await buildAssignment({
      db: schedulingTestDb,
      churchId: ids.churchId,
      participationId,
      shiftId: shift.id,
      shiftRequirementId: requirement.id,
      volunteerId: assigned.volunteer.id,
      roleId: role.id,
      status: 'pending',
    });
    await schedulingTestDb
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.id, participationId));
    const enqueue = vi
      .spyOn(notifications, 'enqueue')
      .mockRejectedValueOnce(new Error('enqueue failed'));
    const managers = createSchedulingManagers({ notifications });
    await expect(
      managers.participationModules.schedulePublisher.publishCycle({
        churchId: ChurchId.from(ids.churchId),
        cycleId: CycleId.from(cycleId),
        ministryId: MinistryId.from(ids.ministryId),
        userId: UserId.from(ids.adminUserId),
        confirmBelowFull: true,
      }),
    ).rejects.toThrow('enqueue failed');
    enqueue.mockRestore();
    expect(await schedulingTestDb.select().from(scheduleLastTold)).toHaveLength(
      0,
    );
    expect(await outboxRows()).toHaveLength(0);
    const rows = await schedulingTestDb.select().from(ministryParticipation);
    expect(rows.find((row) => row.id === participationId)?.state).toBe(
      'assigning',
    );
  });

  it('a Volunteer without Church Membership receives nothing on either channel', async () => {
    const needed = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    await seedNeededShift([needed.id]);
    await seedRoleHolder('ana', needed.id);
    const outsider = await seedMember({
      name: 'Gone',
      email: 'gone@test.com',
      withChurchMembership: false,
    });
    await seedRoleQualification({
      churchId: ids.churchId,
      membershipId: outsider.membership.id,
      roleId: needed.id,
    });

    await buildAvailabilityManager().askSchedule(scheduleKey());

    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(emailSender.sent.map((email) => email.to)).toEqual(['ana@test.com']);
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox.map((row) => row.userId)).not.toContain(
      outsider.volunteer.userId,
    );
  });
});

describe('N8 swap_request_answered through the outbox', () => {
  const pt = { locale: 'pt-BR' } as const;
  const assignmentId = '33333333-3333-4333-8333-333333333333';
  const shift = {
    eventTitle: 'Sunday Service',
    roleName: 'Usher',
    sectorName: 'Main Door',
    startsAt: '2026-12-13T13:30:00.000Z' as Instant,
    endsAt: '2026-12-13T15:00:00.000Z' as Instant,
  };

  function enqueueAnswered({ reply }: { reply?: string }) {
    return unitOfWork.run((tx) =>
      notifications.enqueue({
        tx,
        kind: 'swap_request_answered',
        to: [
          {
            userId: UserId.from(ids.adminUserId),
            churchId: ChurchId.from(ids.churchId),
          },
        ],
        data: {
          assignmentId,
          ministryId: ids.ministryId,
          ministryName: 'Scheduling Ministry A',
          leaderName: 'Lídia Líder',
          churchTimezone: 'America/Sao_Paulo',
          shift,
          reply,
          churchName: 'Scheduling Church A',
        },
      }),
    );
  }

  it('renders the pt-BR email and bell row with the reply and the Assignment-page link, freezing the facts', async () => {
    await enqueueAnswered({ reply: 'Fica com a gente <b>domingo</b>' });
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    const [email] = emailSender.delivered;
    const text = email?.request.text ?? '';
    const link = `https://app.test/app/my-schedule/${assignmentId}?church=${ids.churchId}`;
    expect(email?.request.subject).toBe(
      m.notification_swap_request_answered_title({}, pt),
    );
    expect(text).toContain(
      m.notification_swap_request_answered_body(
        { leaderName: 'Lídia Líder' },
        pt,
      ),
    );
    expect(text).toContain(
      'dom 13 dez · 10:30–12:00 · Sunday Service · Usher · Main Door',
    );
    expect(text).toContain(
      m.notification_swap_request_answered_ask_again({}, pt),
    );
    expect(text).toContain(
      m.notification_swap_request_answered_reply(
        { reply: 'Fica com a gente <b>domingo</b>' },
        pt,
      ),
    );
    expect(text).toContain(m.notification_swap_request_answered_action({}, pt));
    expect(text).toContain(link);
    expect(email?.request.html).not.toContain('<b>domingo');
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      userId: ids.adminUserId,
      kind: 'swap_request_answered',
      data: {
        assignmentId,
        ministryName: 'Scheduling Ministry A',
        leaderName: 'Lídia Líder',
        reply: 'Fica com a gente <b>domingo</b>',
        shift,
      },
    });
  });

  it('omits the reply line when the leader left none', async () => {
    await enqueueAnswered({});
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(emailSender.delivered[0]?.request.text).not.toContain(
      m
        .notification_swap_request_answered_reply({ reply: '' }, pt)
        .split(':')[0],
    );
  });
});

describe('N10 event_changed (add) through the outbox', () => {
  const pt = { locale: 'pt-BR' } as const;
  const eventId = '55555555-5555-4555-8555-555555555555';

  function enqueueAdded({ eventTitle }: { eventTitle: string }) {
    return unitOfWork.run((tx) =>
      notifications.enqueue({
        tx,
        kind: 'event_changed',
        to: [
          {
            userId: UserId.from(ids.adminUserId),
            churchId: ChurchId.from(ids.churchId),
          },
        ],
        data: {
          cycleId,
          cycleName: 'December 2026',
          eventId,
          eventTitle,
          adminName: 'Ana',
          churchName: 'Scheduling Church A',
          churchTimezone: 'America/Sao_Paulo',
          ministries: [{ id: ids.ministryId, name: 'Scheduling Ministry A' }],
          change: {
            kind: 'add',
            start: parseInstant({ value: '2026-12-13T22:00:00.000Z' }),
            end: parseInstant({ value: '2026-12-14T00:00:00.000Z' }),
          },
        },
      }),
    );
  }

  it('a real Open-add sends one row per User, merging leader and fallback lines, and keeps the acting admin a leader recipient', async () => {
    // Before the new Event's start, whatever day the suite runs.
    setTestClock({ instant: '2026-11-02T12:00:00.000Z' as Instant });
    const sibling = await buildMinistry({
      db: schedulingTestDb,
      churchId: ids.churchId,
      name: 'Sibling Ministry',
    });
    const leaderless = await buildMinistry({
      db: schedulingTestDb,
      churchId: ids.churchId,
      name: 'Leaderless Ministry',
    });
    // Leads Ministry A and Sibling, and as a ChurchAdmin is Leaderless's fallback.
    const lead = await seedVolunteerMembership({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Lia',
      email: 'lia@test.com',
      ministryAccessLevel: 'leader',
    });
    await buildMinistryMembership({
      db: schedulingTestDb,
      churchId: ids.churchId,
      ministryId: sibling.id,
      volunteerId: lead.volunteer.id,
      ministryAccessLevel: 'leader',
      roleIds: [],
    });
    await buildChurchMembership({
      db: schedulingTestDb,
      churchId: ids.churchId,
      userId: lead.volunteer.userId,
      accessLevel: 'admin',
    });

    await buildPlanningManager().createEvent({
      churchId: ChurchId.from(ids.churchId),
      actingUserId: UserId.from(ids.adminUserId),
      cycleId: CycleId.from(cycleId),
      title: 'Christmas Morning',
      start: new Date('2026-12-26T10:00:00.000Z'),
      end: new Date('2026-12-26T11:00:00.000Z'),
      eventTimeBlocks: [
        {
          label: 'Morning',
          startTime: new Date('2026-12-26T10:00:00.000Z'),
          endTime: new Date('2026-12-26T11:00:00.000Z'),
        },
      ],
    });

    const ministryIdsByUser = new Map(
      (await outboxRows()).map(({ payload }) => {
        const { to, data } = payload as EventChangedRow;
        const ministryIds = data.ministries.map(({ id }) => id).sort();
        return [to.userId, ministryIds];
      }),
    );
    expect(ministryIdsByUser).toEqual(
      new Map([
        // The acting admin keeps its leader line but is nobody's fallback.
        [ids.adminUserId, [ids.ministryId]],
        [
          lead.volunteer.userId,
          [ids.ministryId, sibling.id, leaderless.id].sort(),
        ],
      ]),
    );
    expect(await outboxRows()).toHaveLength(2);
  });

  it('renders the pt-BR email with an escaped title, Church-Timezone time and an absolute link, and stores the bell row', async () => {
    await enqueueAdded({ eventTitle: 'Vigília <b>especial</b>' });
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    const [email] = emailSender.delivered;
    const text = email?.request.text ?? '';
    expect(email?.request.subject).toBe(
      m.notification_event_changed_add_title(
        { cycleName: 'December 2026', eventTitle: 'Vigília <b>especial</b>' },
        pt,
      ),
    );
    expect(text).toContain('Ana adicionou em dom 13 dez · 19:00–21:00');
    expect(text).toContain(m.notification_event_changed_action({}, pt));
    expect(text).toContain(
      `https://app.test/app/schedules/${ids.ministryId}/${cycleId}?church=${ids.churchId}`,
    );
    expect(email?.request.html).not.toContain('<b>especial');
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      kind: 'event_changed',
      data: { eventId, adminName: 'Ana', change: { kind: 'add' } },
    });
  });

  it('renders a pt-BR move with old and new times, one line per Ministry with the old-answer note, and the Ministry picker link', async () => {
    const sibling = await buildMinistry({
      db: schedulingTestDb,
      churchId: ids.churchId,
      name: 'Louvor',
    });
    await unitOfWork.run((tx) =>
      notifications.enqueue({
        tx,
        kind: 'event_changed',
        to: [
          {
            userId: UserId.from(ids.adminUserId),
            churchId: ChurchId.from(ids.churchId),
          },
        ],
        data: {
          cycleId,
          cycleName: 'December 2026',
          eventId,
          eventTitle: 'Vigília <b>especial</b>',
          adminName: 'Ana',
          churchName: 'Scheduling Church A',
          churchTimezone: 'America/Sao_Paulo',
          ministries: [
            { id: ids.ministryId, name: 'Scheduling Ministry A' },
            { id: sibling.id, name: 'Louvor' },
          ],
          change: {
            kind: 'move',
            previousStart: parseInstant({ value: '2026-12-13T22:00:00.000Z' }),
            previousEnd: parseInstant({ value: '2026-12-14T00:00:00.000Z' }),
            start: parseInstant({ value: '2026-12-20T22:00:00.000Z' }),
            end: parseInstant({ value: '2026-12-21T00:00:00.000Z' }),
            volunteerCount: 3,
            impacts: [
              {
                ministryId: ids.ministryId,
                ministryName: 'Scheduling Ministry A',
                volunteerCount: 2,
                answersGiven: true,
              },
              {
                ministryId: sibling.id,
                ministryName: 'Louvor',
                volunteerCount: 1,
                answersGiven: false,
              },
            ],
          },
        },
      }),
    );
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    const [email] = emailSender.delivered;
    const text = email?.request.text ?? '';
    expect(email?.request.subject).toBe(
      'Alterado: Vigília <b>especial</b> → dom 20 dez · 19:00–21:00',
    );
    expect(text).toContain(
      m.notification_event_changed_move_body_other(
        { adminName: 'Ana', previous: 'dom 13 dez · 19:00–21:00', count: 3 },
        pt,
      ),
    );
    expect(text).toContain(
      `Scheduling Ministry A: 2 voluntários afetados · ${m.prepare_answers_coverage_note({}, pt)}`,
    );
    expect(text).toContain('Louvor: 1 voluntário afetado');
    expect(text).not.toContain(
      `Louvor: 1 voluntário afetado · ${m.prepare_answers_coverage_note({}, pt)}`,
    );
    expect(text).toContain(
      `https://app.test/app/schedules?cycleId=${cycleId}&ministryIds=${ids.ministryId},${sibling.id}&church=${ids.churchId}`,
    );
    expect(email?.request.html).not.toContain('<b>especial');
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox[0]).toMatchObject({
      kind: 'event_changed',
      data: { change: { kind: 'move', volunteerCount: 3 } },
    });
  });

  it('skips and logs a row whose frozen facts predate the typed change instead of rendering undefined', async () => {
    await enqueueAdded({ eventTitle: 'Vigília' });
    for (const row of await outboxRows()) {
      await schedulingTestDb
        .update(outboxMessage)
        .set({
          payload: {
            ...(row.payload as object),
            facts: { cycleName: 'December 2026', churchName: 'X' },
          },
        })
        .where(eq(outboxMessage.id, row.id));
    }
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(0);
    expect(await schedulingTestDb.select().from(notification)).toHaveLength(0);
  });
});

describe('N9 event_cancelled and the N10 cancel variant through the outbox', () => {
  const pt = { locale: 'pt-BR' } as const;
  const eventId = '66666666-6666-4666-8666-666666666666';
  const to = () => [
    {
      userId: UserId.from(ids.adminUserId),
      churchId: ChurchId.from(ids.churchId),
    },
  ];

  it('renders the pt-BR N9 email and bell row with every frozen Shift line, escaped, and the My schedule link', async () => {
    const shift = {
      eventTitle: 'Vigília <b>especial</b>',
      roleName: 'Usher',
      sectorName: 'Main Door',
    };
    await unitOfWork.run((tx) =>
      notifications.enqueue({
        tx,
        kind: 'event_cancelled',
        to: to(),
        data: {
          cycleId,
          eventId,
          eventTitle: 'Vigília <b>especial</b>',
          start: parseInstant({ value: '2026-12-13T13:30:00.000Z' }),
          churchName: 'Scheduling Church A',
          churchTimezone: 'America/Sao_Paulo',
          shifts: [
            {
              ...shift,
              ministryId: ids.ministryId,
              ministryName: 'Scheduling Ministry A',
              startsAt: parseInstant({ value: '2026-12-13T13:30:00.000Z' }),
              endsAt: parseInstant({ value: '2026-12-13T15:00:00.000Z' }),
            },
            {
              ...shift,
              ministryId: ids.ministryId,
              ministryName: 'Scheduling Ministry A',
              startsAt: parseInstant({ value: '2026-12-13T16:00:00.000Z' }),
              endsAt: parseInstant({ value: '2026-12-13T17:00:00.000Z' }),
            },
          ],
        },
      }),
    );
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    const [email] = emailSender.delivered;
    const text = email?.request.text ?? '';
    expect(email?.request.subject).toBe(
      'Cancelado: Vigília <b>especial</b> · dom 13 dez',
    );
    expect(email?.request.from).toContain('Scheduling Church A');
    expect(text).toContain(m.notification_event_cancelled_body({}, pt));
    expect(text).toContain(
      'dom 13 dez · 10:30–12:00 · Vigília <b>especial</b> · Usher · Main Door',
    );
    expect(text).toContain(
      'dom 13 dez · 13:00–14:00 · Vigília <b>especial</b> · Usher · Main Door',
    );
    expect(text).toContain(m.notification_event_cancelled_action({}, pt));
    expect(text).toContain(
      `https://app.test/app/my-schedule?church=${ids.churchId}`,
    );
    expect(email?.request.html).not.toContain('<b>especial');
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      userId: ids.adminUserId,
      kind: 'event_cancelled',
      data: { eventId, eventTitle: 'Vigília <b>especial</b>' },
    });
  });

  it('renders the pt-BR N10 cancel with the cancelled bounds and one told-count line per Ministry', async () => {
    const sibling = await buildMinistry({
      db: schedulingTestDb,
      churchId: ids.churchId,
      name: 'Louvor',
    });
    await unitOfWork.run((tx) =>
      notifications.enqueue({
        tx,
        kind: 'event_changed',
        to: to(),
        data: {
          cycleId,
          cycleName: 'December 2026',
          eventId,
          eventTitle: 'Vigília',
          adminName: 'Ana <i>Admin</i>',
          churchName: 'Scheduling Church A',
          churchTimezone: 'America/Sao_Paulo',
          ministries: [
            { id: ids.ministryId, name: 'Scheduling Ministry A' },
            { id: sibling.id, name: 'Louvor' },
          ],
          change: {
            kind: 'cancel',
            start: parseInstant({ value: '2026-12-13T22:00:00.000Z' }),
            end: parseInstant({ value: '2026-12-14T00:00:00.000Z' }),
            impacts: [
              {
                ministryId: ids.ministryId,
                ministryName: 'Scheduling Ministry A',
                volunteerCount: 2,
              },
              {
                ministryId: sibling.id,
                ministryName: 'Louvor',
                volunteerCount: 0,
              },
            ],
          },
        },
      }),
    );
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    const [email] = emailSender.delivered;
    const text = email?.request.text ?? '';
    expect(email?.request.subject).toBe('Cancelado: Vigília · dom 13 dez');
    expect(text).toContain('dom 13 dez · 19:00–21:00');
    expect(text).toContain(
      m.notification_event_changed_cancel_ministry_other(
        {
          ministryName: 'Scheduling Ministry A',
          adminName: 'Ana <i>Admin</i>',
          count: 2,
        },
        pt,
      ),
    );
    expect(text).toContain(
      'Louvor: Ana <i>Admin</i> cancelou. 0 dos seus voluntários foram avisados.',
    );
    expect(text).toContain(m.notification_event_changed_action({}, pt));
    expect(text).toContain(
      `https://app.test/app/schedules?cycleId=${cycleId}&ministryIds=${ids.ministryId},${sibling.id}&church=${ids.churchId}`,
    );
    expect(email?.request.html).not.toContain('<i>Admin');
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox[0]).toMatchObject({
      kind: 'event_changed',
      data: { change: { kind: 'cancel' } },
    });
  });

  it('skips and logs an N9 row whose frozen facts lack the Shift lines', async () => {
    await unitOfWork.run((tx) =>
      notifications.enqueue({
        tx,
        kind: 'event_cancelled',
        to: to(),
        data: {
          cycleId,
          eventId,
          eventTitle: 'Vigília',
          start: parseInstant({ value: '2026-12-13T22:00:00.000Z' }),
          churchName: 'Scheduling Church A',
          churchTimezone: 'America/Sao_Paulo',
          shifts: [
            {
              eventTitle: 'Vigília',
              roleName: 'Usher',
              sectorName: 'Main Door',
              ministryId: ids.ministryId,
              ministryName: 'Scheduling Ministry A',
              startsAt: parseInstant({ value: '2026-12-13T22:00:00.000Z' }),
              endsAt: parseInstant({ value: '2026-12-14T00:00:00.000Z' }),
            },
          ],
        },
      }),
    );
    for (const row of await outboxRows()) {
      await schedulingTestDb
        .update(outboxMessage)
        .set({
          payload: {
            ...(row.payload as object),
            facts: { eventTitle: 'Vigília', churchName: 'X' },
          },
        })
        .where(eq(outboxMessage.id, row.id));
    }
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(0);
    expect(await schedulingTestDb.select().from(notification)).toHaveLength(0);
  });
});

describe('N2 cycle_ready_to_prepare through the outbox', () => {
  const pt = { locale: 'pt-BR' } as const;

  interface EnqueueReadyInput {
    userId: string;
    ministryIds: string[];
  }

  function enqueueReady({ userId, ministryIds }: EnqueueReadyInput) {
    return unitOfWork.run((tx) =>
      notifications.enqueue({
        tx,
        kind: 'cycle_ready_to_prepare',
        to: [
          {
            userId: UserId.from(userId),
            churchId: ChurchId.from(ids.churchId),
          },
        ],
        data: { cycleId, ministryIds },
      }),
    );
  }

  async function seedKids() {
    return buildMinistry({
      db: schedulingTestDb,
      churchId: ids.churchId,
      name: 'Kids <b>& Co</b>',
    });
  }

  it('delivers one pt-BR email and one bell row listing both led Ministries, linking to the Cycle-preserving picker', async () => {
    const kids = await seedKids();
    await enqueueReady({
      userId: ids.adminUserId,
      ministryIds: [ids.ministryId, kids.id],
    });
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(1);
    const [email] = emailSender.delivered;
    const text = email?.request.text ?? '';
    const html = email?.request.html ?? '';
    const pickerUrl = `https://app.test/app/schedules?cycleId=${cycleId}&ministryIds=${kids.id},${ids.ministryId}&church=${ids.churchId}`;
    expect(email?.request.to).toBe('sched-admin@test.com');
    expect(email?.request.subject).toBe(
      m.notification_cycle_ready_to_prepare_title(
        { cycleName: 'December 2026' },
        pt,
      ),
    );
    expect(email?.request.from).toContain('Scheduling Church A');
    expect(text).toContain(
      m.email_greeting_notification({ firstName: 'Scheduling' }, pt),
    );
    expect(text).toContain(
      m.notification_cycle_ready_to_prepare_body(
        {
          cycleName: 'December 2026',
          startDate: '01/12/2026',
          endDate: '01/01/2027',
          events: m.notification_cycle_ready_to_prepare_events_one({}, pt),
        },
        pt,
      ),
    );
    expect(text).toContain(
      m.notification_cycle_ready_to_prepare_ministries_other(
        { ministryNames: 'Kids <b>& Co</b>, Scheduling Ministry A' },
        pt,
      ),
    );
    expect(text).toContain(
      m.notification_cycle_ready_to_prepare_action({}, pt),
    );
    expect(text).toContain(pickerUrl);
    expect(text).toContain(
      m.email_footer_membership({ churchName: 'Scheduling Church A' }, pt),
    );
    expect(html).not.toContain('<b>&');
    expect(html).toContain('Kids &lt;b&gt;&amp; Co&lt;/b&gt;');
    expect(html).toContain(pickerUrl.replaceAll('&', '&amp;'));

    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      userId: ids.adminUserId,
      kind: 'cycle_ready_to_prepare',
      data: {
        cycleId,
        cycleName: 'December 2026',
        cycleStartDate: '2026-12-01',
        cycleEndDate: '2027-01-01',
        eventCount: 1,
        ministries: [
          { id: kids.id, name: 'Kids <b>& Co</b>' },
          { id: ids.ministryId, name: 'Scheduling Ministry A' },
        ],
      },
    });
  });

  it('links a single-Ministry leader straight to that Schedule for the Cycle', async () => {
    await enqueueReady({
      userId: ids.adminUserId,
      ministryIds: [ids.ministryId],
    });
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    await buildDrainer(emailSender).drainOnce({ limit: 10 });

    const text = emailSender.delivered[0]?.request.text ?? '';
    expect(text).toContain(
      m.notification_cycle_ready_to_prepare_ministries_one(
        { ministryNames: 'Scheduling Ministry A' },
        pt,
      ),
    );
    expect(text).toContain(
      `https://app.test/app/schedules/${ids.ministryId}/${cycleId}?church=${ids.churchId}`,
    );
  });

  it('delivers nothing on either channel to a leader no longer in the Church at delivery', async () => {
    await enqueueReady({
      userId: ids.adminUserId,
      ministryIds: [ids.ministryId],
    });
    await schedulingTestDb
      .delete(member)
      .where(
        and(
          eq(member.userId, ids.adminUserId),
          eq(member.organizationId, ids.churchId),
        ),
      );
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(0);
    expect(await schedulingTestDb.select().from(notification)).toHaveLength(0);
  });

  it('skips and logs a row whose frozen facts predate the Ministry list instead of rendering undefined', async () => {
    await enqueueReady({
      userId: ids.adminUserId,
      ministryIds: [ids.ministryId],
    });
    const oldFacts = {
      cycleId,
      cycleName: 'December 2026',
      cycleStartDate: '2026-12-01',
      cycleEndDate: '2027-01-01',
      churchName: 'Scheduling Church A',
      actionUrl: 'https://app.test/schedules',
    };
    for (const row of await outboxRows()) {
      await schedulingTestDb
        .update(outboxMessage)
        .set({ payload: { ...(row.payload as object), facts: oldFacts } })
        .where(eq(outboxMessage.id, row.id));
    }
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(0);
    expect(await schedulingTestDb.select().from(notification)).toHaveLength(0);
    expect(await outboxRows()).toEqual([
      expect.objectContaining({
        status: 'sent',
        channelOutcomes: { email: 'skipped', inbox: 'skipped' },
      }),
    ]);
  });

  it('retries only the failed sink: the bell row lands later and the email is never sent twice', async () => {
    await enqueueReady({
      userId: ids.adminUserId,
      ministryIds: [ids.ministryId],
    });
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const inbox = new FlakyInboxRepository({
      db: schedulingTestDb,
      inboxKinds,
    });
    inbox.failuresLeft = 1;
    const drainer = buildDrainer(emailSender, inbox);

    await drainer.drainOnce({ limit: 10 });
    expect(emailSender.delivered).toHaveLength(1);
    expect(await schedulingTestDb.select().from(notification)).toHaveLength(0);

    await schedulingTestDb
      .update(outboxMessage)
      .set({ scheduledFor: new Date(0) });
    await drainer.drainOnce({ limit: 10 });

    expect(emailSender.delivered).toHaveLength(1);
    expect(await schedulingTestDb.select().from(notification)).toHaveLength(1);
    expect(await outboxRows()).toEqual([
      expect.objectContaining({
        status: 'sent',
        channelOutcomes: { email: 'delivered', inbox: 'delivered' },
      }),
    ]);
  });
});

describe('availability delivery facts resolved per recipient', () => {
  const scope = () => ({ cycleId, ministryId: ids.ministryId });
  const recipient = (userId: string) => ({
    churchId: ChurchId.from(ids.churchId),
    userId: UserId.from(userId),
  });

  afterEach(() => resetClock());

  async function seedAsk(answerBy: string | null) {
    await schedulingTestDb.insert(availabilityAsk).values({
      churchId: ids.churchId,
      ...scope(),
      askedAt: new Date('2026-11-01T12:00:00.000Z'),
      answerBy,
    });
  }

  async function enqueue(
    kind: 'availability_opened' | 'availability_reminder',
    userId: string,
  ) {
    await unitOfWork.run((tx) =>
      notifications.enqueue({
        tx,
        kind,
        to: [recipient(userId)],
        data: { ...scope(), checkId: '5d000000-0000-4000-8000-000000000001' },
      }),
    );
  }

  it('counts each Volunteer the Shifts needing a Role they hold, in email and bell', async () => {
    const guitar = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Guitar',
    });
    const vocal = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Vocal',
    });
    await seedNeededShift([guitar.id, vocal.id]);
    await seedNeededShift([guitar.id]);
    await seedNeededShift([guitar.id]);
    const guitarist = await seedRoleHolder('ana', guitar.id);
    const singer = await seedRoleHolder('bia', vocal.id);
    await seedAsk(null);
    await enqueue('availability_opened', guitarist);
    await enqueue('availability_opened', singer);
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    await buildDrainer(emailSender).drainOnce({ limit: 10 });

    const counts = Object.fromEntries(
      emailSender.sent.map((email) => [
        email.to,
        (email as AvailabilityEmail).shiftCount,
      ]),
    );
    expect(counts).toEqual({ 'ana@test.com': 3, 'bia@test.com': 1 });
    const inbox = await schedulingTestDb.select().from(notification);
    const bell = Object.fromEntries(
      inbox.map((row) => [
        row.userId,
        (row.data as { shiftCount?: number }).shiftCount,
      ]),
    );
    expect(bell).toEqual({ [guitarist]: 3, [singer]: 1 });
  });

  it('carries a moved Deadline in the next Remind while delivered rows keep their frozen one', async () => {
    const guitar = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Guitar',
    });
    await seedNeededShift([guitar.id]);
    const userId = await seedRoleHolder('ana', guitar.id);
    await seedAsk('2999-01-10');
    await enqueue('availability_opened', userId);
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const drainer = buildDrainer(emailSender);
    await drainer.drainOnce({ limit: 10 });

    await schedulingTestDb
      .update(availabilityAsk)
      .set({ answerBy: '2999-02-20' })
      .where(eq(availabilityAsk.cycleId, cycleId));
    await enqueue('availability_reminder', userId);
    await drainer.drainOnce({ limit: 10 });

    expect(emailSender.sent).toMatchObject([
      { kind: 'availability.opened', answerBy: '2999-01-10' },
      { kind: 'availability.reminder', answerBy: '2999-02-20' },
    ]);
    const inbox = await schedulingTestDb.select().from(notification);
    const opened = inbox.find((row) => row.kind === 'availability_opened');
    const reminded = inbox.find((row) => row.kind === 'availability_reminder');
    expect(opened?.data).toMatchObject({ answerBy: '2999-01-10' });
    expect(reminded?.data).toMatchObject({ answerBy: '2999-02-20' });
  });

  it('a real Remind carries the moved Deadline to the not-confirmed and Answer by to the newly eligible, even past it', async () => {
    const guitar = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Guitar',
    });
    await seedNeededShift([guitar.id]);
    await seedRoleHolder('ana', guitar.id);
    const manager = buildAvailabilityManager();
    setTestClock({ instant: '2026-11-02T12:00:00.000Z' as Instant });
    await manager.askSchedule({
      ...scheduleKey(),
      answerBy: parseCalendarDay({ value: '2026-11-10' }),
    });
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const drainer = buildDrainer(emailSender);
    await drainer.drainOnce({ limit: 10 });
    await manager.setDeadline({
      ...scheduleKey(),
      answerBy: parseCalendarDay({ value: '2026-11-20' }),
    });
    await seedRoleHolder('bia', guitar.id);

    setTestClock({ instant: '2026-11-25T12:00:00.000Z' as Instant });
    await manager.remindSchedule(scheduleKey());
    await drainer.drainOnce({ limit: 10 });

    const [opening, ...afterRemind] = emailSender.sent;
    expect(opening).toMatchObject({
      kind: 'availability.opened',
      to: 'ana@test.com',
      answerBy: '2026-11-10',
    });
    expect(afterRemind).toHaveLength(2);
    expect(afterRemind).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'availability.reminder',
          to: 'ana@test.com',
          answerBy: '2026-11-20',
          deadlinePassed: true,
        }),
        expect.objectContaining({
          kind: 'availability.opened',
          to: 'bia@test.com',
          answerBy: '2026-11-20',
        }),
      ]),
    );
  });

  it('marks the Deadline passed only once the Church Timezone has left that day', async () => {
    const guitar = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Guitar',
    });
    await seedNeededShift([guitar.id]);
    const userId = await seedRoleHolder('ana', guitar.id);
    await seedAsk('2026-11-20');
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const drainer = buildDrainer(emailSender);

    // 02:30 UTC on the 21st is still 23:30 on the 20th in America/Sao_Paulo.
    setTestClock({ instant: '2026-11-21T02:30:00.000Z' as Instant });
    await enqueue('availability_reminder', userId);
    await drainer.drainOnce({ limit: 10 });
    setTestClock({ instant: '2026-11-21T03:30:00.000Z' as Instant });
    await enqueue('availability_reminder', userId);
    await drainer.drainOnce({ limit: 10 });

    expect(emailSender.sent).toMatchObject([
      { answerBy: '2026-11-20', deadlinePassed: false },
      { answerBy: '2026-11-20', deadlinePassed: true },
    ]);
  });

  it('omits the Deadline when the ask has none, or there is no ask record', async () => {
    const userId = await seedRoleHolder(
      'ana',
      (
        await seedRole({
          churchId: ids.churchId,
          ministryId: ids.ministryId,
          name: 'Guitar',
        })
      ).id,
    );
    await enqueue('availability_opened', userId);
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const drainer = buildDrainer(emailSender);
    await drainer.drainOnce({ limit: 10 });
    await seedAsk(null);
    await enqueue('availability_reminder', userId);
    await drainer.drainOnce({ limit: 10 });

    expect(emailSender.sent).toHaveLength(2);
    for (const email of emailSender.sent) {
      expect(email).not.toHaveProperty('answerBy', expect.anything());
      expect(email).not.toHaveProperty('deadlinePassed', expect.anything());
    }
  });
});

describe('N7 swap_request through the outbox', () => {
  const pt = { locale: 'pt-BR' } as const;
  const swapRequestId = '77777777-7777-4777-8777-777777777777';

  it('delivers one pt-BR email and one bell row naming the Volunteer, Shift line, note and board link', async () => {
    await unitOfWork.run((tx) =>
      notifications.enqueue({
        tx,
        kind: 'swap_request',
        to: [
          {
            userId: UserId.from(ids.adminUserId),
            churchId: ChurchId.from(ids.churchId),
          },
        ],
        data: {
          swapRequestId,
          cycleId,
          ministryId: ids.ministryId,
          ministryName: 'Recepção',
          churchName: 'Scheduling Church A',
          churchTimezone: 'America/Sao_Paulo',
          volunteerName: 'Maria Souza',
          shift: {
            eventTitle: 'Culto',
            roleName: 'Recepcionista',
            sectorName: 'Portaria',
            startsAt: '2030-10-13T13:00:00.000Z' as Instant,
            endsAt: '2030-10-13T15:00:00.000Z' as Instant,
          },
          note: 'João cobre',
        },
      }),
    );
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(1);
    const email = emailSender.delivered[0];
    const text = email?.request.text ?? '';
    expect(email?.request.subject).toBe(
      m.notification_swap_request_title({ volunteerName: 'Maria Souza' }, pt),
    );
    expect(text).toContain(
      m.notification_swap_request_body(
        {
          ministryName: 'Recepção',
          shift: 'dom 13 out · 10:00–12:00 · Culto · Recepcionista · Portaria',
        },
        pt,
      ),
    );
    expect(text).toContain(
      m.notification_swap_request_note({ note: 'João cobre' }, pt),
    );
    expect(text).toContain(
      `https://app.test/app/schedules/${ids.ministryId}/${cycleId}/assign?swapRequest=${swapRequestId}&church=${ids.churchId}`,
    );
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      userId: ids.adminUserId,
      kind: 'swap_request',
      data: { swapRequestId, volunteerName: 'Maria Souza', note: 'João cobre' },
    });
  });
});

describe('ministry_removed through the outbox', () => {
  const pt = { locale: 'pt-BR' } as const;
  const membershipId = '55555555-5555-4555-8555-555555555555';

  interface EnqueueRemovedInput {
    actorId?: string;
    message?: string;
  }

  function enqueueRemoved({ actorId, message }: EnqueueRemovedInput) {
    return unitOfWork.run((tx) =>
      coreNotifications.enqueue({
        tx,
        kind: 'ministry_removed',
        to: [
          {
            userId: UserId.from(ids.adminUserId),
            churchId: ChurchId.from(ids.churchId),
          },
        ],
        data: {
          membershipId,
          ministryId: ids.ministryId,
          actorId: actorId ?? ids.adminUserId,
          ...(message === undefined ? {} : { message }),
        },
      }),
    );
  }

  it('resolves the Ministry and remover at delivery: one pt-BR email and one bell row with the message, opening Início', async () => {
    await enqueueRemoved({ message: 'Obrigado por <b>tudo</b>' });
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(1);
    const email = emailSender.delivered[0];
    const text = email?.request.text ?? '';
    expect(email?.request.subject).toBe(
      m.notification_ministry_removed_title(
        { ministryName: 'Scheduling Ministry A' },
        pt,
      ),
    );
    expect(text).toContain(
      m.notification_ministry_removed_body(
        { actorName: 'Scheduling Admin' },
        pt,
      ),
    );
    expect(text).toContain(
      m.notification_ministry_removed_message(
        { message: 'Obrigado por <b>tudo</b>' },
        pt,
      ),
    );
    expect(text).toContain(
      `${m.notification_ministry_removed_action({}, pt)}: https://app.test/app`,
    );
    expect(email?.request.html).not.toContain('<b>tudo');
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      userId: ids.adminUserId,
      kind: 'ministry_removed',
      data: {
        membershipId,
        ministryId: ids.ministryId,
        ministryName: 'Scheduling Ministry A',
        actorName: 'Scheduling Admin',
        message: 'Obrigado por <b>tudo</b>',
      },
    });
  });

  it('leaves the message line out of both channels when none was written', async () => {
    await enqueueRemoved({});
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    await buildDrainer(emailSender).drainOnce({ limit: 10 });

    const text = emailSender.delivered[0]?.request.text ?? '';
    expect(text).toContain(
      m.notification_ministry_removed_body(
        { actorName: 'Scheduling Admin' },
        pt,
      ),
    );
    expect(text).not.toContain(
      m
        .notification_ministry_removed_message({ message: '' }, pt)
        .split(':')[0],
    );
    const [row] = await schedulingTestDb.select().from(notification);
    expect(row?.data).not.toHaveProperty('message');
  });

  it('skips both channels, not fails, when the remover can no longer be named', async () => {
    await enqueueRemoved({ actorId: 'gone-user' });
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.sent).toHaveLength(0);
    expect(await schedulingTestDb.select().from(notification)).toHaveLength(0);
    expect(await outboxRows()).toSatisfy(
      (rows: { status: string; channelOutcomes: unknown }[]) =>
        rows.length === 1 &&
        rows.every(
          (row) =>
            row.status === 'sent' &&
            JSON.stringify(row.channelOutcomes) ===
              JSON.stringify({ email: 'skipped', inbox: 'skipped' }),
        ),
    );
  });
});

describe('ministry_leader_level_changed through the outbox', () => {
  const membershipId = '55555555-5555-4555-8555-555555555555';

  function enqueueLevelChanged(ministryAccessLevel: 'leader' | 'volunteer') {
    return unitOfWork.run((tx) =>
      coreNotifications.enqueue({
        tx,
        kind: 'ministry_leader_level_changed',
        to: [
          {
            userId: UserId.from(ids.adminUserId),
            churchId: ChurchId.from(ids.churchId),
          },
        ],
        data: { membershipId, ministryId: ids.ministryId, ministryAccessLevel },
      }),
    );
  }

  it('names the Ministry at delivery for a new leader: one pt-BR email and one bell row, opening the Ministry', async () => {
    const pt = { locale: 'pt-BR' } as const;
    await enqueueLevelChanged('leader');
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(1);
    const email = emailSender.delivered[0];
    const text = email?.request.text ?? '';
    expect(email?.request.subject).toBe(
      m.notification_ministry_leader_level_leader_title(
        { ministryName: 'Scheduling Ministry A' },
        pt,
      ),
    );
    expect(text).toContain(
      m.notification_ministry_leader_level_leader_body({}, pt),
    );
    expect(text).toContain(
      `${m.notification_ministry_leader_level_open_ministry({}, pt)}: https://app.test/app/ministries/${ids.ministryId}`,
    );
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      userId: ids.adminUserId,
      kind: 'ministry_leader_level_changed',
      data: {
        membershipId,
        ministryId: ids.ministryId,
        ministryName: 'Scheduling Ministry A',
        ministryAccessLevel: 'leader',
      },
    });
  });

  it('tells a leader made volunteer in their own words, by email and bell', async () => {
    const pt = { locale: 'pt-BR' } as const;
    await enqueueLevelChanged('volunteer');
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    const email = emailSender.delivered[0];
    expect(email?.request.subject).toBe(
      m.notification_ministry_leader_level_volunteer_title(
        { ministryName: 'Scheduling Ministry A' },
        pt,
      ),
    );
    expect(email?.request.text ?? '').toContain(
      m.notification_ministry_leader_level_volunteer_body({}, pt),
    );
    expect(email?.request.text ?? '').toMatch(
      /Ir para o início: https:\/\/app\.test\/app(\?|\n|$)/,
    );
    const [row] = await schedulingTestDb.select().from(notification);
    expect(row).toMatchObject({
      kind: 'ministry_leader_level_changed',
      data: { ministryAccessLevel: 'volunteer' },
    });
  });

  it('skips both channels, not fails, when the Ministry is gone', async () => {
    await unitOfWork.run((tx) =>
      coreNotifications.enqueue({
        tx,
        kind: 'ministry_leader_level_changed',
        to: [
          {
            userId: UserId.from(ids.adminUserId),
            churchId: ChurchId.from(ids.churchId),
          },
        ],
        data: {
          membershipId,
          ministryId: '00000000-0000-4000-8000-000000000000',
          ministryAccessLevel: 'leader',
        },
      }),
    );
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.sent).toHaveLength(0);
    expect(await schedulingTestDb.select().from(notification)).toHaveLength(0);
    expect(await outboxRows()).toSatisfy(
      (rows: { status: string; channelOutcomes: unknown }[]) =>
        rows.length === 1 &&
        rows.every(
          (row) =>
            row.status === 'sent' &&
            JSON.stringify(row.channelOutcomes) ===
              JSON.stringify({ email: 'skipped', inbox: 'skipped' }),
        ),
    );
  });
});

describe('ministry_added through the outbox', () => {
  const pt = { locale: 'pt-BR' } as const;
  /** The base seed's admin: Ministry A's leader, holding no Role. */
  const membershipId = '44444444-4444-4444-8444-4444444444a1';

  interface EnqueueAddedInput {
    actorId?: string;
    membership?: string;
    /** What the add found open, as it enqueues it. */
    open?: {
      openChecks?: { cycleId: string; cycleName: string; checkId: string }[];
      publishedSchedules?: { cycleId: string; cycleName: string }[];
    };
  }

  function enqueueAdded({ actorId, membership, open }: EnqueueAddedInput = {}) {
    return unitOfWork.run((tx) =>
      coreNotifications.enqueue({
        tx,
        kind: 'ministry_added',
        to: [
          {
            userId: UserId.from(ids.adminUserId),
            churchId: ChurchId.from(ids.churchId),
          },
        ],
        data: {
          membershipId: membership ?? membershipId,
          ministryId: ids.ministryId,
          actorId: actorId ?? ids.adminUserId,
          ...open,
        },
      }),
    );
  }

  const openLine = (text: string) =>
    text.includes('Responda sua disponibilidade') ||
    text.includes('já está publicada');

  it('lists each open check and published Schedule, one line each, in the pt-BR email and the bell row', async () => {
    const march = {
      cycleId: '66666666-6666-4666-8666-666666666601',
      cycleName: 'Março',
      checkId: '66666666-6666-4666-8666-666666666602',
    };
    const april = {
      cycleId: '66666666-6666-4666-8666-666666666603',
      cycleName: 'Abril',
    };
    await enqueueAdded({
      open: { openChecks: [march], publishedSchedules: [april] },
    });
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    const text = emailSender.delivered[0]?.request.text ?? '';
    expect(text).toContain('Responda sua disponibilidade para Março');
    expect(text).toContain('A escala de Abril já está publicada');
    const [row] = await schedulingTestDb.select().from(notification);
    expect(row?.data).toMatchObject({
      openChecks: [march],
      publishedSchedules: [april],
    });
  });

  it('lists nothing open for empty lists or a row stored before them', async () => {
    await enqueueAdded({ open: { openChecks: [], publishedSchedules: [] } });
    await enqueueAdded();
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(2);
    for (const email of emailSender.delivered) {
      expect(openLine(email.request.text ?? '')).toBe(false);
    }
    const rows = await schedulingTestDb.select().from(notification);
    expect(rows).toHaveLength(2);
    expect(
      rows.map((row) => {
        const data = row.data as Record<string, unknown>;
        return [data.openChecks ?? null, data.publishedSchedules ?? null];
      }),
    ).toEqual(
      expect.arrayContaining([
        [[], []],
        [null, null],
      ]),
    );
  });

  /** Makes the seeded membership a volunteer holding Vocal and Violão. */
  async function makeVolunteerWithRoles() {
    await schedulingTestDb
      .delete(accessGrant)
      .where(eq(accessGrant.ministryId, ids.ministryId));
    for (const name of ['Violão', 'Vocal']) {
      const held = await buildRole({
        db: schedulingTestDb,
        churchId: ids.churchId,
        ministryId: ids.ministryId,
        name,
      });
      await schedulingTestDb.insert(ministryMembershipRole).values({
        churchId: ids.churchId,
        ministryMembershipId: membershipId,
        roleId: held.id,
      });
    }
  }

  it('names the Ministry, the adder and the Roles at delivery: one pt-BR email and one bell row, opening Início', async () => {
    await makeVolunteerWithRoles();
    await enqueueAdded();
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(1);
    const email = emailSender.delivered[0];
    const text = email?.request.text ?? '';
    expect(email?.request.subject).toBe(
      'Você agora faz parte de Scheduling Ministry A',
    );
    expect(text).toContain(
      'Scheduling Admin adicionou você como Violão e Vocal.',
    );
    expect(text).toContain(
      `${m.notification_ministry_added_action({}, pt)}: https://app.test/app`,
    );
    const inbox = await schedulingTestDb.select().from(notification);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      userId: ids.adminUserId,
      kind: 'ministry_added',
      data: {
        membershipId,
        ministryId: ids.ministryId,
        ministryName: 'Scheduling Ministry A',
        actorName: 'Scheduling Admin',
        ministryAccessLevel: 'volunteer',
        roleNames: ['Violão', 'Vocal'],
      },
    });
  });

  it('tells someone added as Ministry leader that they lead it, Roles aside', async () => {
    await enqueueAdded();
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    await buildDrainer(emailSender).drainOnce({ limit: 10 });

    const email = emailSender.delivered[0];
    expect(email?.request.subject).toBe(
      'Você agora faz parte de Scheduling Ministry A',
    );
    expect(email?.request.text).toContain(
      'Scheduling Admin adicionou você como líder do ministério.',
    );
    const [row] = await schedulingTestDb.select().from(notification);
    expect(row?.data).toMatchObject({
      ministryAccessLevel: 'leader',
      roleNames: [],
    });
  });

  it.each([
    [
      'a volunteer, when the membership ended before it was sent',
      'volunteer',
      () =>
        schedulingTestDb
          .update(ministryMembership)
          .set({ status: 'inactive', leftAt: new Date() })
          .where(eq(ministryMembership.id, membershipId)),
    ],
    [
      'a leader, when the Ministry was archived before it was sent',
      'leader',
      () =>
        schedulingTestDb
          .update(ministry)
          .set({ deletedAt: new Date() })
          .where(eq(ministry.id, ids.ministryId)),
    ],
  ])('tells someone added as Ministry leader that they are %s', async (_, level, happened) => {
    await enqueueAdded();
    await happened();
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    await buildDrainer(emailSender).drainOnce({ limit: 10 });

    const [row] = await schedulingTestDb.select().from(notification);
    expect(row?.data).toMatchObject({ ministryAccessLevel: level });
  });

  it('skips and logs both channels, not fails, when the adder or the membership is gone', async () => {
    await enqueueAdded({ actorId: 'gone-user' });
    await enqueueAdded({ membership: '55555555-5555-4555-8555-555555555555' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.sent).toHaveLength(0);
    expect(await schedulingTestDb.select().from(notification)).toHaveLength(0);
    expect(await outboxRows()).toEqual([
      expect.objectContaining({
        status: 'sent',
        channelOutcomes: { email: 'skipped', inbox: 'skipped' },
      }),
      expect.objectContaining({
        status: 'sent',
        channelOutcomes: { email: 'skipped', inbox: 'skipped' },
      }),
    ]);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('skips and logs a row whose frozen facts predate the Role names instead of rendering undefined', async () => {
    await enqueueAdded();
    const oldFacts = {
      membershipId,
      ministryId: ids.ministryId,
      ministryName: 'Scheduling Ministry A',
      actorName: 'Scheduling Admin',
      churchName: 'Scheduling Church A',
      actionUrl: 'https://app.test/app',
    };
    for (const row of await outboxRows()) {
      await schedulingTestDb
        .update(outboxMessage)
        .set({ payload: { ...(row.payload as object), facts: oldFacts } })
        .where(eq(outboxMessage.id, row.id));
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });

    const result = await buildDrainer(emailSender).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(0);
    expect(await schedulingTestDb.select().from(notification)).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('frozen facts predate a required field'),
    );
    warn.mockRestore();
  });
});

describe('a first Assignment after publishing (#1469)', () => {
  beforeEach(() => {
    setTestClock({ instant: '2026-11-02T12:00:00.000Z' as Instant });
  });
  afterEach(() => resetClock());

  const vigil = {
    eventTitle: 'Christmas Vigil',
    roleName: 'Host',
    sectorName: 'Geral',
  };
  const early = {
    ...vigil,
    startsAt: '2026-12-25T02:30:00.000Z',
    endsAt: '2026-12-25T03:15:00.000Z',
  };
  const late = {
    ...vigil,
    startsAt: '2026-12-25T03:15:00.000Z',
    endsAt: '2026-12-25T04:00:00.000Z',
  };

  /** Ana told at Publish on the early Shift; Bruno qualified and never told; a free late Shift. */
  async function seedSchedule({ publish: publishOnSeed = true } = {}) {
    const ana = await seedMember({ name: 'Ana', email: 'ana@test.com' });
    const bruno = await seedMember({ name: 'Bruno', email: 'bruno@test.com' });
    const role = await seedRole({
      churchId: ids.churchId,
      ministryId: ids.ministryId,
      name: 'Host',
    });
    for (const { membership } of [ana, bruno])
      await seedRoleQualification({
        churchId: ids.churchId,
        membershipId: membership.id,
        roleId: role.id,
      });
    const needs = [];
    for (const { startsAt, endsAt } of [early, late]) {
      const booked = await seedShift({
        churchId: ids.churchId,
        participationId,
        eventTimeBlockId,
        startTime: new Date(startsAt),
        endTime: new Date(endsAt),
        label: 'Shift',
      });
      const requirement = await seedRequirement({
        churchId: ids.churchId,
        participationId,
        shiftId: booked.id,
        roleId: role.id,
        peopleNeeded: 2,
      });
      needs.push({
        shiftId: ShiftId.from(booked.id),
        shiftRequirementId: ShiftRequirementId.from({ raw: requirement.id }),
      });
    }
    const [earlyNeed, lateNeed] = needs as [
      (typeof needs)[number],
      (typeof needs)[number],
    ];
    const anaEarly = await buildAssignment({
      db: schedulingTestDb,
      churchId: ids.churchId,
      participationId,
      shiftId: earlyNeed.shiftId,
      shiftRequirementId: earlyNeed.shiftRequirementId,
      volunteerId: ana.volunteer.id,
      roleId: role.id,
      status: 'pending',
    });
    await schedulingTestDb
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.id, participationId));
    const managers = createSchedulingManagers({ notifications });
    const publishInput = {
      churchId: ChurchId.from(ids.churchId),
      cycleId: CycleId.from(cycleId),
      ministryId: MinistryId.from(ids.ministryId),
      userId: UserId.from(ids.adminUserId),
      confirmBelowFull: true,
    };
    const publish = () =>
      managers.participationModules.schedulePublisher.publishCycle(
        publishInput,
      );
    if (publishOnSeed) await publish();
    const assign = (volunteer: typeof ana, need: typeof earlyNeed) =>
      managers.assignmentManager.createParticipationAssignment({
        churchId: ChurchId.from(ids.churchId),
        volunteerId: VolunteerId.from(volunteer.volunteer.id),
        actorId: UserId.from(ids.adminUserId),
        ...need,
      });
    const unsentCount = async () =>
      (
        await managers.participationModules.scheduleBuilderReader.getCycleBuilderData(
          publishInput,
        )
      ).affectedVolunteerCount;
    const sendUpdates = () =>
      managers.participationModules.schedulePublisher.sendScheduleUpdates(
        publishInput,
      );
    return {
      ana,
      bruno,
      anaEarly,
      earlyNeed,
      lateNeed,
      managers,
      publish,
      assign,
      unsentCount,
      sendUpdates,
    };
  }

  /** The outbox payloads written by `act`. */
  async function enqueuedBy(act: () => Promise<unknown>) {
    const before = new Set((await outboxRows()).map(({ id }) => id));
    await act();
    return (await outboxRows())
      .filter(({ id }) => !before.has(id))
      .map(({ payload }) => payload);
  }

  const publishedTo = (userId: string, shifts: object[]) => ({
    kind: 'schedule_published',
    to: { userId, churchId: ids.churchId },
    data: {
      cycleId,
      cycleName: 'December 2026',
      ministryId: ids.ministryId,
      ministryName: 'Scheduling Ministry A',
      churchName: 'Scheduling Church A',
      churchAccent: null,
      churchLogoUrl: null,
      churchTimezone: 'America/Sao_Paulo',
      shifts,
    },
  });

  it('delivers one schedule_published at once with the Shifts in the Church Timezone, and Send updates and its count leave it out', async () => {
    const { bruno, earlyNeed, lateNeed, assign, unsentCount, sendUpdates } =
      await seedSchedule();

    const sent = await enqueuedBy(async () => {
      await assign(bruno, lateNeed);
    });
    expect(sent).toEqual([publishedTo(bruno.volunteer.userId, [late])]);
    // A second Assignment is a change to someone now told.
    expect(
      await enqueuedBy(async () => {
        await assign(bruno, earlyNeed);
      }),
    ).toEqual([]);
    expect(await unsentCount()).toBe(1);
    const updates = await enqueuedBy(sendUpdates);
    expect(updates).toEqual([
      expect.objectContaining({
        kind: 'schedule_updated',
        to: { userId: bruno.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            { kind: 'added', assignment: expect.objectContaining(early) },
          ],
        }),
      }),
    ]);

    setTestClock({ instant: '2026-12-20T09:00:00.000Z' as Instant });
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    await buildDrainer(emailSender).drainOnce({ limit: 10 });
    expect(
      emailSender.sent.filter(
        (email) =>
          email.to === 'bruno@test.com' && email.kind === 'schedule.published',
      ),
    ).toEqual([
      expect.objectContaining({
        churchTimezone: 'America/Sao_Paulo',
        actionUrl: `https://app.test/app/my-schedule?church=${ids.churchId}`,
        shifts: [expect.objectContaining(late)],
      }),
    ]);
    expect(
      (await schedulingTestDb.select().from(notification)).filter(
        (row) =>
          row.userId === bruno.volunteer.userId &&
          row.kind === 'schedule_published',
      ),
    ).toHaveLength(1);
  });

  it('a first Assignment alone leaves Send updates nothing to send and the count at 0', async () => {
    const { bruno, lateNeed, assign, unsentCount, sendUpdates } =
      await seedSchedule();
    await assign(bruno, lateNeed);
    expect(await unsentCount()).toBe(0);
    await expect(sendUpdates()).rejects.toMatchObject({
      code: 'NO_UNSENT_CHANGES',
    });
  });

  it('a Volunteer told before, even one emptied and told, gets nothing at once and is listed by Send updates', async () => {
    const {
      ana,
      anaEarly,
      lateNeed,
      managers,
      assign,
      unsentCount,
      sendUpdates,
    } = await seedSchedule();
    await managers.assignmentManager.deleteAssignment({
      churchId: ChurchId.from(ids.churchId),
      assignmentId: AssignmentId.from(anaEarly.id),
      actorId: UserId.from(ids.adminUserId),
    });
    await sendUpdates();

    expect(
      await enqueuedBy(async () => {
        await assign(ana, lateNeed);
      }),
    ).toEqual([]);
    expect(await unsentCount()).toBe(1);
    expect(await enqueuedBy(sendUpdates)).toEqual([
      expect.objectContaining({
        kind: 'schedule_updated',
        to: { userId: ana.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            { kind: 'added', assignment: expect.objectContaining(late) },
          ],
        }),
      }),
    ]);
  });

  it("a first Assignment through reassign's replace step sends schedule_published like the board's create", async () => {
    const { ana, bruno, anaEarly, managers, sendUpdates } =
      await seedSchedule();

    const sent = await enqueuedBy(() =>
      managers.assignmentManager.reassignParticipationAssignment({
        churchId: ChurchId.from(ids.churchId),
        assignmentId: AssignmentId.from(anaEarly.id),
        volunteerId: VolunteerId.from(bruno.volunteer.id),
        actorId: UserId.from(ids.adminUserId),
      } as never),
    );
    expect(sent).toEqual([publishedTo(bruno.volunteer.userId, [early])]);
    expect(await enqueuedBy(sendUpdates)).toEqual([
      expect.objectContaining({
        kind: 'schedule_updated',
        to: { userId: ana.volunteer.userId, churchId: ids.churchId },
        data: expect.objectContaining({
          changes: [
            { kind: 'removed', assignment: expect.objectContaining(early) },
          ],
        }),
      }),
    ]);
  });

  it('Assignments added before publishing send nothing new', async () => {
    const { bruno, lateNeed, assign, publish } = await seedSchedule({
      publish: false,
    });
    expect(
      await enqueuedBy(async () => {
        await assign(bruno, lateNeed);
      }),
    ).toEqual([]);
    const published = await enqueuedBy(publish);
    expect(published).toHaveLength(2);
    expect(published).toContainEqual(
      publishedTo(bruno.volunteer.userId, [late]),
    );
  });

  it("a first Assignment made by a Swap request cover sends only the cover's own Notification, and Send updates doesn't repeat it", async () => {
    const { ana, bruno, anaEarly, unsentCount, sendUpdates } =
      await seedSchedule();
    const [request] = await schedulingTestDb
      .insert(swapRequest)
      .values({
        churchId: ids.churchId,
        assignmentId: anaEarly.id,
        status: 'open',
        raisedBy: ana.volunteer.userId,
      })
      .returning();
    const swaps = buildDrizzleSwapRequestManager({
      db: schedulingTestDb,
      notifications,
    });

    const sent = await enqueuedBy(() =>
      swaps.cover({
        churchId: ChurchId.from(ids.churchId),
        userId: UserId.from(ids.adminUserId),
        ministryId: MinistryId.from(ids.ministryId),
        swapRequestId: SwapRequestId.from(request?.id as string),
        replacementVolunteerId: VolunteerId.from(bruno.volunteer.id),
      }),
    );
    expect(
      sent.map((payload) => {
        const { kind, to } = payload as { kind: string; to: object };
        return { kind, to };
      }),
    ).toEqual([
      {
        kind: 'swap_request_covered',
        to: { userId: ana.volunteer.userId, churchId: ids.churchId },
      },
      {
        kind: 'swap_request_placed',
        to: { userId: bruno.volunteer.userId, churchId: ids.churchId },
      },
    ]);
    expect(await unsentCount()).toBe(0);
    await expect(sendUpdates()).rejects.toMatchObject({
      code: 'NO_UNSENT_CHANGES',
    });
  });
});
