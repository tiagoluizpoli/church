import {
  accessGrant,
  actuallyServes,
  assignment,
  assignmentAudit,
  church,
  member,
  ministryMembershipRole,
  ministryParticipation,
  organization,
  shiftRequirement,
  unavailableShift,
  volunteer,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { parseCalendarDay, parseInstant, parseTimeOfDay } from '@lunalabs/time';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import {
  buildChurch,
  buildChurchMembership,
  buildProvisionedChurch,
} from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import { buildEventTemplate } from '@/seeds/builders/planning';
import {
  buildAssignedShift,
  buildAssignment,
  buildAssignmentAudit,
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildAvailabilityCheck,
  buildUnavailableShift,
} from '@/seeds/builders/unavailable-shift';
import {
  buildMinistryMembership,
  buildVolunteer,
  buildVolunteerWithMembership,
} from '@/seeds/builders/volunteer';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { storedChurchRole } from '@/tests/test-support/stored-church-role';

const CHURCH_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_USER_ID = 'builders-admin';
const VOLUNTEER_USER_ID = 'builders-volunteer';

/**
 * The shared builders compose representative graphs against the explicit
 * integration database. The seed-contract assertion set lives in the recipe
 * suites; these cases only prove each shape composes and reads back through
 * the tables that own it.
 */
describe('integration composition of the shared seed builders', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('writes only to the integration-purpose database', async () => {
    const url = new URL(getIntegrationDatabaseUrl());
    const [row] = (await testDb.execute(sql`select current_database() as name`))
      .rows;

    expect(row?.name).toBe(url.pathname.slice(1));
    expect(row?.name).toMatch(/_int$/);
  });

  it('provisions a Church through the real Church Provisioning operation', async () => {
    const provisioned = await buildProvisionedChurch({
      db: testDb,
      id: CHURCH_ID,
      name: 'Provisioned Church',
      slug: 'provisioned-church',
      timezone: 'America/Sao_Paulo',
      adminEmail: 'admin@provisioned.test',
      adminInvitationId: '99999999-9999-4999-8999-999999999999',
    });

    const [row] = await testDb
      .select({
        slug: organization.slug,
        timezone: church.timezone,
      })
      .from(organization)
      .innerJoin(church, eq(church.id, organization.id))
      .where(eq(organization.id, provisioned.church.id));
    expect(row).toEqual({
      slug: 'provisioned-church',
      timezone: 'America/Sao_Paulo',
    });
  });

  it('builds a direct-state Church with a Church Membership for a User', async () => {
    await buildUser({
      db: testDb,
      id: ADMIN_USER_ID,
      name: 'Admin',
      email: 'Admin@Builders.test',
    });
    const built = await buildChurch({
      db: testDb,
      id: CHURCH_ID,
      name: 'Built Church',
      slug: 'built-church',
      timezone: 'UTC',
    });
    await buildChurchMembership({
      db: testDb,
      churchId: built.id,
      userId: ADMIN_USER_ID,
      accessLevel: 'admin',
    });

    const members = await testDb
      .select({ userId: member.userId, role: storedChurchRole })
      .from(member)
      .where(eq(member.organizationId, built.id));
    expect(members).toEqual([{ userId: ADMIN_USER_ID, role: 'owner' }]);
  });

  it('builds a Ministry structure of Sectors and Roles inside one Church', async () => {
    await buildChurch({
      db: testDb,
      id: CHURCH_ID,
      name: 'Built Church',
      slug: 'built-church',
      timezone: 'UTC',
    });
    const ministry = await buildMinistry({
      db: testDb,
      churchId: CHURCH_ID,
      id: '33333333-3333-4333-8333-333333333331',
      name: 'Hospitality',
    });
    const sector = await buildSector({
      db: testDb,
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      id: '33333333-3333-4333-8333-333333333341',
      name: 'Main Door',
    });
    const role = await buildRole({
      db: testDb,
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      id: '33333333-3333-4333-8333-333333333351',
      name: 'Usher',
    });

    expect(sector).toMatchObject({
      ministryId: ministry.id,
      churchId: CHURCH_ID,
    });
    expect(role).toMatchObject({
      ministryId: ministry.id,
      churchId: CHURCH_ID,
    });
  });

  it("gives every built Ministry Scheduling's part, serving unless a stop was asked for", async () => {
    await buildChurch({
      db: testDb,
      id: CHURCH_ID,
      name: 'Built Church',
      slug: 'built-church',
      timezone: 'UTC',
    });
    const [plain, allIn, stopped] = await Promise.all(
      (
        [
          ['33333333-3333-4333-8333-333333333361', 'Plain', {}],
          [
            '33333333-3333-4333-8333-333333333362',
            'All in',
            { defaultDirection: 'all_in' },
          ],
          [
            '33333333-3333-4333-8333-333333333363',
            'Stopped',
            { schedulingStopRequestedAt: new Date('2026-01-01T00:00:00Z') },
          ],
        ] as const
      ).map(([id, name, options]) =>
        buildMinistry({
          db: testDb,
          churchId: CHURCH_ID,
          id,
          name,
          ...options,
        }),
      ),
    );
    const settings = new DrizzleMinistrySchedulingSettingsRepository({
      db: testDb,
    });
    const churchId = ChurchId.from(CHURCH_ID);
    const ids = [plain, allIn, stopped].map((built) =>
      MinistryId.from(built?.id ?? ''),
    );

    expect(await settings.listServing({ churchId, ministryIds: ids })).toEqual(
      ids.slice(0, 2),
    );
    expect(await settings.listDirections({ churchId })).toEqual(
      new Map([[ids[1], 'all_in']]),
    );
  });

  it('qualifies a Volunteer only for the Roles granted and retires a profile with leftAt', async () => {
    await buildUser({
      db: testDb,
      id: VOLUNTEER_USER_ID,
      name: 'Vol',
      email: 'vol@builders.test',
    });
    await buildChurch({
      db: testDb,
      id: CHURCH_ID,
      name: 'Built Church',
      slug: 'built-church',
      timezone: 'UTC',
    });
    const ministry = await buildMinistry({
      db: testDb,
      churchId: CHURCH_ID,
      id: '33333333-3333-4333-8333-333333333331',
      name: 'Hospitality',
    });
    const usher = await buildRole({
      db: testDb,
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      id: '33333333-3333-4333-8333-333333333351',
      name: 'Usher',
    });
    await buildRole({
      db: testDb,
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      id: '33333333-3333-4333-8333-333333333352',
      name: 'Greeter',
    });
    const retired = await buildVolunteer({
      db: testDb,
      churchId: CHURCH_ID,
      userId: VOLUNTEER_USER_ID,
      id: '44444444-4444-4444-8444-444444444441',
      leftAt: parseInstant({ value: '2024-01-01T00:00:00Z' }),
    });
    const active = await buildVolunteer({
      db: testDb,
      churchId: CHURCH_ID,
      userId: VOLUNTEER_USER_ID,
      id: '44444444-4444-4444-8444-444444444442',
    });
    const membership = await buildMinistryMembership({
      db: testDb,
      churchId: CHURCH_ID,
      volunteerId: active.id,
      ministryId: ministry.id,
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      ministryAccessLevel: 'volunteer',
      roleIds: [usher.id],
      teams: [],
    });

    expect(retired.leftAt).toEqual(new Date('2024-01-01T00:00:00Z'));
    const activeProfiles = await testDb
      .select()
      .from(volunteer)
      .where(
        and(eq(volunteer.userId, VOLUNTEER_USER_ID), isNull(volunteer.leftAt)),
      );
    expect(activeProfiles.map((row) => row.id)).toEqual([active.id]);

    const grants = await testDb
      .select()
      .from(ministryMembershipRole)
      .where(eq(ministryMembershipRole.ministryMembershipId, membership.id));
    expect(grants.map((grant) => grant.roleId)).toEqual([usher.id]);
  });

  it('builds an ended Ministry Membership with its withdrawn check beside a fresh rejoined one', async () => {
    await buildUser({
      db: testDb,
      id: VOLUNTEER_USER_ID,
      name: 'Vol',
      email: 'vol@builders.test',
    });
    await buildChurch({
      db: testDb,
      id: CHURCH_ID,
      name: 'Built Church',
      slug: 'built-church',
      timezone: 'UTC',
    });
    const ministry = await buildMinistry({
      db: testDb,
      churchId: CHURCH_ID,
      name: 'Hospitality',
    });
    const usher = await buildRole({
      db: testDb,
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      name: 'Usher',
    });
    const profile = await buildVolunteer({
      db: testDb,
      churchId: CHURCH_ID,
      userId: VOLUNTEER_USER_ID,
    });
    const cycle = await buildCycle({
      db: testDb,
      churchId: CHURCH_ID,
      name: 'June',
      startDate: parseCalendarDay({ value: '2024-06-01' }),
      endDate: parseCalendarDay({ value: '2024-06-30' }),
      state: 'open',
    });
    const leftAt = parseInstant({ value: '2024-06-10T12:00:00Z' });
    const ended = await buildMinistryMembership({
      db: testDb,
      churchId: CHURCH_ID,
      volunteerId: profile.id,
      ministryId: ministry.id,
      ministryAccessLevel: 'volunteer',
      status: 'inactive',
      leftAt,
      roleIds: [usher.id],
    });
    const withdrawn = await buildAvailabilityCheck({
      db: testDb,
      churchId: CHURCH_ID,
      cycleId: cycle.id,
      ministryMembershipId: ended.id,
      state: 'confirmed',
      withdrawnAt: leftAt,
    });
    const rejoined = await buildMinistryMembership({
      db: testDb,
      churchId: CHURCH_ID,
      volunteerId: profile.id,
      ministryId: ministry.id,
      ministryAccessLevel: 'volunteer',
      roleIds: [usher.id],
    });
    const fresh = await buildAvailabilityCheck({
      db: testDb,
      churchId: CHURCH_ID,
      cycleId: cycle.id,
      ministryMembershipId: rejoined.id,
    });

    expect(ended).toMatchObject({
      status: 'inactive',
      leftAt: new Date('2024-06-10T12:00:00Z'),
    });
    expect(withdrawn).toMatchObject({
      state: 'confirmed',
      withdrawnAt: new Date('2024-06-10T12:00:00Z'),
    });
    expect(rejoined).toMatchObject({ status: 'active', leftAt: null });
    expect(fresh).toMatchObject({ state: 'pending', withdrawnAt: null });
  });

  it('builds a User, its Volunteer profile and Ministry Membership in one call', async () => {
    await buildChurch({
      db: testDb,
      id: CHURCH_ID,
      name: 'Built Church',
      slug: 'built-church',
      timezone: 'America/Sao_Paulo',
    });
    const ministry = await buildMinistry({
      db: testDb,
      churchId: CHURCH_ID,
      name: 'Hospitality',
    });

    const built = await buildVolunteerWithMembership({
      db: testDb,
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      name: 'Composite',
      email: 'Composite@builders.test',
      ministryAccessLevel: 'leader',
    });

    expect(built.user.email).toBe('composite@builders.test');
    expect(built.volunteer).toMatchObject({
      churchId: CHURCH_ID,
      userId: built.user.id,
      status: 'active',
    });
    expect(built.membership).toMatchObject({
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      volunteerId: built.volunteer.id,
      status: 'active',
    });
    const grants = await testDb
      .select({
        churchId: accessGrant.churchId,
        ministryId: accessGrant.ministryId,
        role: accessGrant.role,
      })
      .from(accessGrant)
      .where(eq(accessGrant.userId, built.user.id));
    expect(grants).toEqual([
      {
        churchId: CHURCH_ID,
        ministryId: ministry.id,
        role: 'ministry-leader',
      },
    ]);
  });

  it('composes a scheduling graph from Cycle to audited Assignment', async () => {
    await buildUser({
      db: testDb,
      id: ADMIN_USER_ID,
      name: 'Admin',
      email: 'admin@builders.test',
    });
    await buildChurch({
      db: testDb,
      id: CHURCH_ID,
      name: 'Built Church',
      slug: 'built-church',
      timezone: 'UTC',
    });
    const ministry = await buildMinistry({
      db: testDb,
      churchId: CHURCH_ID,
      id: '33333333-3333-4333-8333-333333333331',
      name: 'Hospitality',
    });
    const usher = await buildRole({
      db: testDb,
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      id: '33333333-3333-4333-8333-333333333351',
      name: 'Usher',
    });
    const door = await buildSector({
      db: testDb,
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      id: '33333333-3333-4333-8333-333333333341',
      name: 'Main Door',
    });
    const volunteerRow = await buildVolunteer({
      db: testDb,
      churchId: CHURCH_ID,
      userId: ADMIN_USER_ID,
      id: '44444444-4444-4444-8444-444444444441',
    });
    const start = parseInstant({ value: '2024-06-05T09:00:00Z' });
    const end = parseInstant({ value: '2024-06-05T11:00:00Z' });
    const cycle = await buildCycle({
      db: testDb,
      churchId: CHURCH_ID,
      name: 'June cycle',
      startDate: parseCalendarDay({ value: '2024-06-01' }),
      endDate: parseCalendarDay({ value: '2024-07-01' }),
      state: 'draft',
    });
    const planned = await buildEvent({
      db: testDb,
      churchId: CHURCH_ID,
      cycleId: cycle.id,
      title: 'Youth Gathering',
      start,
      end,
      status: 'draft',
    });
    const eventTimeBlock = await buildEventTimeBlock({
      db: testDb,
      churchId: CHURCH_ID,
      eventId: planned.id,
      start,
      end,
      label: 'Morning Service',
    });
    const participation = await buildMinistryParticipation({
      db: testDb,
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      eventId: planned.id,
      state: 'preparing',
      eventTimeBlockIds: [eventTimeBlock.id],
    });
    const shiftRow = await buildShift({
      db: testDb,
      churchId: CHURCH_ID,
      participationId: participation.id,
      eventTimeBlockId: eventTimeBlock.id,
      start,
      end,
    });
    await buildShiftRequirement({
      db: testDb,
      churchId: CHURCH_ID,
      participationId: participation.id,
      shiftId: shiftRow.id,
      roleId: usher.id,
      sectorId: door.id,
      peopleNeeded: 2,
    });
    const [requirement] = await testDb.select().from(shiftRequirement);
    expect(requirement).toMatchObject({ sectorId: door.id });
    const sideDoor = await buildSector({
      db: testDb,
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      name: 'Side Door',
    });
    const sideRequirement = await buildShiftRequirement({
      db: testDb,
      churchId: CHURCH_ID,
      participationId: participation.id,
      shiftId: shiftRow.id,
      roleId: usher.id,
      sectorId: sideDoor.id,
      peopleNeeded: 1,
    });
    await expect(
      buildAssignment({
        db: testDb,
        churchId: CHURCH_ID,
        participationId: participation.id,
        shiftId: shiftRow.id,
        roleId: usher.id,
        volunteerId: volunteerRow.id,
        shiftRequirementId: undefined as never,
        status: 'pending',
      }),
    ).rejects.toThrow('explicit ShiftRequirement');
    const assigned = await buildAssignment({
      db: testDb,
      churchId: CHURCH_ID,
      participationId: participation.id,
      shiftId: shiftRow.id,
      volunteerId: volunteerRow.id,
      roleId: usher.id,
      shiftRequirementId: sideRequirement.id,
      status: 'pending',
      assignedAt: parseInstant({ value: '2024-06-01T10:00:00Z' }),
      assignedBy: ADMIN_USER_ID,
    });
    expect(assigned).toMatchObject({
      shiftRequirementId: sideRequirement.id,
      churchId: CHURCH_ID,
      participationId: participation.id,
      shiftId: shiftRow.id,
      roleId: usher.id,
    });
    await buildAssignmentAudit({
      db: testDb,
      churchId: CHURCH_ID,
      assignmentId: assigned.id,
      actorId: ADMIN_USER_ID,
      action: 'created',
      occurredAt: parseInstant({ value: '2024-06-01T10:00:00Z' }),
    });

    const membership = await buildMinistryMembership({
      db: testDb,
      churchId: CHURCH_ID,
      volunteerId: volunteerRow.id,
      ministryId: ministry.id,
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      ministryAccessLevel: 'volunteer',
      roleIds: [],
    });
    const check = await buildAvailabilityCheck({
      db: testDb,
      churchId: CHURCH_ID,
      cycleId: cycle.id,
      ministryMembershipId: membership.id,
    });
    await buildUnavailableShift({
      db: testDb,
      churchId: CHURCH_ID,
      availabilityCheckId: check.id,
      shiftId: shiftRow.id,
    });

    expect(check.state).toBe('pending');
    const unavailableShifts = await testDb
      .select()
      .from(unavailableShift)
      .where(eq(unavailableShift.availabilityCheckId, check.id));
    expect(
      unavailableShifts.map((unavailableShift) => unavailableShift.shiftId),
    ).toEqual([shiftRow.id]);
    expect(cycle.startDate).toEqual(new Date('2024-06-01T00:00:00Z'));
    const [storedAssignment] = await testDb
      .select()
      .from(assignment)
      .where(eq(assignment.id, assigned.id));
    expect(storedAssignment).toMatchObject({
      status: 'pending',
      assignedBy: ADMIN_USER_ID,
      assignedAt: new Date('2024-06-01T10:00:00Z'),
    });
    const audits = await testDb
      .select()
      .from(assignmentAudit)
      .where(eq(assignmentAudit.assignmentId, assigned.id));
    expect(audits).toHaveLength(1);
    const inclusions = await testDb
      .select()
      .from(actuallyServes)
      .innerJoin(
        ministryParticipation,
        and(
          eq(ministryParticipation.ministryId, actuallyServes.ministryId),
          eq(ministryParticipation.id, participation.id),
        ),
      );
    expect(inclusions).toHaveLength(1);
  });

  it('builds an Event Time Block, Shift and Assignment for a Volunteer in one step', async () => {
    await buildUser({
      db: testDb,
      id: ADMIN_USER_ID,
      name: 'Admin',
      email: 'admin@builders.test',
    });
    await buildChurch({
      db: testDb,
      id: CHURCH_ID,
      name: 'Built Church',
      slug: 'built-church',
      timezone: 'UTC',
    });
    const ministry = await buildMinistry({
      db: testDb,
      churchId: CHURCH_ID,
      name: 'Hospitality',
    });
    const usher = await buildRole({
      db: testDb,
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      name: 'Usher',
    });
    const volunteerRow = await buildVolunteer({
      db: testDb,
      churchId: CHURCH_ID,
      userId: ADMIN_USER_ID,
    });
    const start = parseInstant({ value: '2024-06-05T09:00:00Z' });
    const end = parseInstant({ value: '2024-06-05T10:00:00Z' });
    const cycle = await buildCycle({
      db: testDb,
      churchId: CHURCH_ID,
      name: 'June cycle',
      startDate: parseCalendarDay({ value: '2024-06-01' }),
      endDate: parseCalendarDay({ value: '2024-07-01' }),
      state: 'draft',
    });
    const planned = await buildEvent({
      db: testDb,
      churchId: CHURCH_ID,
      cycleId: cycle.id,
      title: 'Sunday',
      start,
      end,
      status: 'scheduled',
    });
    const participation = await buildMinistryParticipation({
      db: testDb,
      churchId: CHURCH_ID,
      ministryId: ministry.id,
      eventId: planned.id,
      state: 'published',
      eventTimeBlockIds: [],
    });

    const assigned = await buildAssignedShift({
      db: testDb,
      churchId: CHURCH_ID,
      eventId: planned.id,
      participationId: participation.id,
      volunteerId: volunteerRow.id,
      roleId: usher.id,
      start,
      end,
      status: 'pending',
    });

    expect(assigned.eventTimeBlock.eventId).toBe(planned.id);
    expect(assigned.shift).toMatchObject({
      eventTimeBlockId: assigned.eventTimeBlock.id,
      participationId: participation.id,
    });
    expect(assigned.assignment).toMatchObject({
      shiftId: assigned.shift.id,
      volunteerId: volunteerRow.id,
      status: 'pending',
    });
  });

  it('builds an Event Template with ordered Time Blocks', async () => {
    await buildChurch({
      db: testDb,
      id: CHURCH_ID,
      name: 'Built Church',
      slug: 'built-church',
      timezone: 'UTC',
    });
    const built = await buildEventTemplate({
      db: testDb,
      churchId: CHURCH_ID,
      name: 'Sunday',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [
        {
          label: 'Early',
          startTime: parseTimeOfDay({ value: '08:00' }),
          endTime: parseTimeOfDay({ value: '09:00' }),
          order: 1,
        },
        {
          label: 'Late',
          startTime: parseTimeOfDay({ value: '10:00' }),
          endTime: parseTimeOfDay({ value: '11:00' }),
          order: 2,
        },
      ],
    });

    expect(built.template).toMatchObject({
      name: 'Sunday',
      recurrence: { kind: 'weekly', weekdays: [0] },
    });
    expect(built.blocks.map((block) => block.label)).toEqual(['Early', 'Late']);
  });

  it.each([
    ['draft', 'draft', false],
    ['open', 'open', true],
    ['past-from-draft', 'past', false],
    ['past-from-open', 'past', true],
  ] as const)('builds a %s Cycle with its Open history', async (lifecycle, state, hasBeenOpened) => {
    await buildChurch({
      db: testDb,
      id: CHURCH_ID,
      name: 'Built Church',
      slug: 'built-church',
      timezone: 'UTC',
    });

    const built = await buildCycle({
      db: testDb,
      churchId: CHURCH_ID,
      name: 'June',
      startDate: parseCalendarDay({ value: '2024-06-01' }),
      endDate: parseCalendarDay({ value: '2024-06-30' }),
      state: lifecycle,
    });

    expect(built).toMatchObject({ state, hasBeenOpened });
  });
});
