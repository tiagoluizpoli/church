import {
  assignment,
  event,
  ministryParticipation,
  user,
  volunteer,
} from '@church/db';
import { parseCalendarDay } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { runSeedRecipe } from '@/seeds/recipe';
import { createDevelopmentRecipe } from '@/seeds/recipes/development';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

// The month after this anchor, February 2027, has only four Sundays.
const ANCHOR = parseCalendarDay({ value: '2027-01-01' });

describe("Kids' published Schedule in the development seed", () => {
  it('gives the Volunteer persona a Shift even in the shortest month', async () => {
    await truncateAll();
    const seeded = await runSeedRecipe({
      db: testDb,
      recipe: createDevelopmentRecipe({
        anchor: ANCHOR,
        objectStorage: new InMemoryObjectStorage(),
      }),
    });

    const assignments = await testDb
      .select({ id: assignment.id })
      .from(assignment)
      .innerJoin(volunteer, eq(volunteer.id, assignment.volunteerId))
      .innerJoin(user, eq(user.id, volunteer.userId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, assignment.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(
        and(
          eq(user.email, 'rafael.moura@igreja-semente.test'),
          eq(event.cycleId, seeded.swapBoardCycle.id),
        ),
      );

    expect(assignments.length).toBeGreaterThan(0);
  }, 120_000);
});
