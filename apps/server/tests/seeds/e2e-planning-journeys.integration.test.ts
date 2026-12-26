import {
  cycle,
  eventTemplate,
  member,
  ministryMembership,
  templateTimeBlock,
  usuallyServes,
  usualSetup,
} from '@church/db';
import { type CalendarDay, parseCalendarDay } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ensurePlatformOperator } from '@/scripts/ensure-platform-operator';
import { SEED_PLATFORM_OPERATOR_ID } from '@/seeds/blueprints/credentials';
import { runE2eJourneyRecipe } from '@/seeds/e2e/journey-recipe';
import { createCycleAccessRecipe } from '@/seeds/e2e/recipes/cycle-access';
import { createCycleTenantsRecipe } from '@/seeds/e2e/recipes/cycle-tenants';
import { createEventTemplatesRecipe } from '@/seeds/e2e/recipes/event-templates';
import { createMinistryWorkspaceIndexRecipe } from '@/seeds/e2e/recipes/ministry-workspace-index';
import { createPlanningAdminRecipe } from '@/seeds/e2e/recipes/planning-admin';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { storedChurchRole } from '@/tests/test-support/stored-church-role';
import { storedMinistryLevel } from '@/tests/test-support/stored-ministry-level';

const ANCHOR: CalendarDay = parseCalendarDay({ value: '2026-12-28' });

interface ChurchIdInput {
  churchId: string;
}

async function cyclesOf({ churchId }: ChurchIdInput) {
  return await testDb
    .select({
      name: cycle.name,
      state: cycle.state,
    })
    .from(cycle)
    .where(eq(cycle.churchId, churchId));
}

async function accessLevelsOf({ churchId }: ChurchIdInput) {
  const rows = await testDb
    .select({ accessLevel: storedChurchRole })
    .from(member)
    .where(eq(member.organizationId, churchId));
  return rows.map((row) => row.accessLevel).sort();
}

describe('planning journey recipes (#329 planning cluster)', () => {
  beforeEach(async () => {
    await truncateAll();
    await ensurePlatformOperator({
      db: testDb,
      id: SEED_PLATFORM_OPERATOR_ID,
    });
  });

  it('planning-admin holds a non-leading admin, distinct Worship leader and Volunteer but no cycle, with a window after the anchor', async () => {
    const journey = await runE2eJourneyRecipe({
      db: testDb,
      recipe: createPlanningAdminRecipe({
        journeyKey: 'alpha',
        anchor: ANCHOR,
      }),
    });

    expect(await cyclesOf({ churchId: journey.church.id })).toEqual([]);
    expect(await accessLevelsOf({ churchId: journey.church.id })).toEqual([
      'member',
      'member',
      'owner',
    ]);
    expect(journey.personas.admin.userId).not.toBe(
      journey.personas.leader.userId,
    );
    expect(journey.personas.leader.userId).not.toBe(
      journey.personas.volunteer.userId,
    );
    expect(journey.ministries.worship.id).toBeDefined();
    const memberships = await testDb
      .select({
        volunteerId: ministryMembership.volunteerId,
        ministryId: ministryMembership.ministryId,
        accessLevel: storedMinistryLevel,
      })
      .from(ministryMembership)
      .where(eq(ministryMembership.churchId, journey.church.id));
    expect(memberships).toEqual(
      expect.arrayContaining([
        {
          volunteerId: journey.personas.leader.volunteerId,
          ministryId: journey.ministries.worship.id,
          accessLevel: 'leader',
        },
      ]),
    );
    expect(
      memberships.some(
        (membership) =>
          membership.volunteerId === journey.personas.admin.volunteerId,
      ),
    ).toBe(false);
    expect(journey.cycleWindow).toEqual({
      startDate: '2027-01-02',
      endDate: '2027-01-29',
    });
  });

  it('planning-admin composes a source-bound Usual setup for the leader handoff', async () => {
    const journey = await runE2eJourneyRecipe({
      db: testDb,
      recipe: createPlanningAdminRecipe({
        journeyKey: 'alpha',
        anchor: ANCHOR,
      }),
    });
    const setups = await testDb
      .select({
        template: eventTemplate.name,
        label: templateTimeBlock.label,
        ministryId: usualSetup.ministryId,
        serves: usuallyServes.serves,
        shiftSplit: usualSetup.shiftSplit,
        headcounts: usualSetup.headcounts,
      })
      .from(usualSetup)
      .innerJoin(
        usuallyServes,
        and(
          eq(usuallyServes.ministryId, usualSetup.ministryId),
          eq(
            usuallyServes.templateTimeBlockId,
            usualSetup.sourceTemplateTimeBlockId,
          ),
        ),
      )
      .innerJoin(
        templateTimeBlock,
        eq(templateTimeBlock.id, usualSetup.sourceTemplateTimeBlockId),
      )
      .innerJoin(
        eventTemplate,
        eq(eventTemplate.id, templateTimeBlock.templateId),
      )
      .where(eq(usualSetup.churchId, journey.church.id));
    expect(setups).toEqual([
      {
        template: 'J5 Worship',
        label: 'Welcome',
        ministryId: journey.ministries.worship.id,
        serves: true,
        shiftSplit: { kind: 'equal', count: 1 },
        headcounts: [
          {
            shiftIndex: 0,
            sectorId: journey.ministries.worship.sectors.main.id,
            roleId: journey.ministries.worship.roles.usher.id,
            peopleNeeded: 1,
          },
        ],
      },
    ]);
  });

  it('event-templates holds an admin and two templates, with no cycle', async () => {
    const journey = await runE2eJourneyRecipe({
      db: testDb,
      recipe: createEventTemplatesRecipe({
        journeyKey: 'alpha',
        anchor: ANCHOR,
      }),
    });

    expect(await cyclesOf({ churchId: journey.church.id })).toEqual([]);
    expect(await accessLevelsOf({ churchId: journey.church.id })).toEqual([
      'owner',
    ]);
    expect(journey.templates.map((template) => template.name)).toEqual([
      'Culto de domingo',
      'Oração de quarta',
    ]);
    const stored = await testDb
      .select({ name: eventTemplate.name })
      .from(eventTemplate)
      .where(eq(eventTemplate.churchId, journey.church.id));
    expect(stored).toHaveLength(2);
  });

  it('cycle-access adds one open cycle inside the window', async () => {
    const journey = await runE2eJourneyRecipe({
      db: testDb,
      recipe: createCycleAccessRecipe({
        journeyKey: 'alpha',
        anchor: ANCHOR,
      }),
    });

    expect(await cyclesOf({ churchId: journey.church.id })).toEqual([
      { name: journey.cycle.name, state: 'open' },
    ]);
  });

  it('cycle-tenants gives each Church only its own draft cycle', async () => {
    const journey = await runE2eJourneyRecipe({
      db: testDb,
      recipe: createCycleTenantsRecipe({
        journeyKey: 'alpha',
        anchor: ANCHOR,
      }),
    });

    expect(await cyclesOf({ churchId: journey.churchA.church.id })).toEqual([
      { name: journey.churchA.cycle.name, state: 'draft' },
    ]);
    expect(await cyclesOf({ churchId: journey.churchB.church.id })).toEqual([
      { name: journey.churchB.cycle.name, state: 'draft' },
    ]);
    expect(journey.churchA.cycle.name).not.toContain(
      journey.churchB.cycle.name,
    );
    expect(journey.churchB.cycle.name).not.toContain(
      journey.churchA.cycle.name,
    );
  });

  it('ministry-workspace-index has two Ministries and a leader of one only', async () => {
    const journey = await runE2eJourneyRecipe({
      db: testDb,
      recipe: createMinistryWorkspaceIndexRecipe({
        journeyKey: 'alpha',
        anchor: ANCHOR,
      }),
    });

    expect(journey.ministries.worship.name).toBe('Louvor');
    expect(journey.ministries.care.name).toBe('Cuidado');
    expect(await accessLevelsOf({ churchId: journey.church.id })).toEqual([
      'member',
      'owner',
    ]);
  });
});
