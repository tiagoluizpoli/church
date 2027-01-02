import {
  churchAddress,
  churchContact,
  churchLegalProfile,
  churchSocialLink,
  member,
  ministry,
  ministryMembership,
  organization,
  templateTimeBlock,
  user,
  volunteer,
} from '@church/db';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { churchContactSchema } from '@/modules/core/domain/church-contact';
import { PILOT_CHURCH } from '@/seeds/blueprints/pilot-church';
import { runSeedRecipe } from '@/seeds/recipe';
import { minimalChurchRecipe } from '@/seeds/recipes/minimal-church';
import { createPilotChurchRecipe } from '@/seeds/recipes/pilot-church';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { storedMinistryLevel } from '@/tests/test-support/stored-ministry-level';

const TABLES = {
  organization,
  user,
  member,
  ministry,
  ministryMembership,
  churchAddress,
  churchContact,
  churchSocialLink,
  churchLegalProfile,
  templateTimeBlock,
};

/** Fictional, as every name in the repository is. */
const PEOPLE = {
  Louvor: { leaders: ['João da Graça'], volunteers: ['Bia Luz'] },
};

async function rowCounts() {
  const counts: Record<string, number> = {};
  for (const [name, table] of Object.entries(TABLES)) {
    counts[name] = await testDb.$count(table);
  }
  return counts;
}

beforeEach(async () => {
  await truncateAll();
});

describe('pilot-church seed recipe', () => {
  it('loads beside another Church, and a reload replaces only its own rows', async () => {
    await runSeedRecipe({ db: testDb, recipe: minimalChurchRecipe });
    const before = await rowCounts();

    const first = await runSeedRecipe({
      db: testDb,
      recipe: createPilotChurchRecipe({ people: PEOPLE }),
    });
    const loaded = await rowCounts();
    expect(first.church.slug).toBe(PILOT_CHURCH.church.slug);
    const added = Object.fromEntries(
      Object.entries(loaded).map(([name, count]) => [
        name,
        count - (before[name] ?? 0),
      ]),
    );
    expect(added).toEqual({
      organization: 1,
      user: 3,
      member: 3,
      ministry: 7,
      ministryMembership: 2,
      churchAddress: 1,
      churchContact: 3,
      churchSocialLink: 3,
      churchLegalProfile: 1,
      templateTimeBlock: 4,
    });

    const emails = await testDb.select({ email: user.email }).from(user);
    expect(emails).toContainEqual({
      email: 'joao.da.graca@igreja-da-restauracao.test',
    });

    const levels = await testDb
      .select({ name: user.name, level: storedMinistryLevel })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .innerJoin(user, eq(user.id, volunteer.userId))
      .where(eq(ministryMembership.churchId, first.church.id))
      .orderBy(user.name);
    expect(levels).toEqual([
      { name: 'Bia Luz', level: 'volunteer' },
      { name: 'João da Graça', level: 'leader' },
    ]);

    const second = await runSeedRecipe({
      db: testDb,
      recipe: createPilotChurchRecipe({ people: PEOPLE }),
    });
    expect(second).toEqual(first);
    expect(await rowCounts()).toEqual(loaded);
  });

  it('refuses people of a Ministry the Church does not have', async () => {
    await expect(
      runSeedRecipe({
        db: testDb,
        recipe: createPilotChurchRecipe({
          people: { Projecao: { leaders: [], volunteers: ['Bia Luz'] } },
        }),
      }),
    ).rejects.toThrow('no Ministry Projecao');
  });

  it('holds only contacts the app itself would accept', () => {
    for (const contact of PILOT_CHURCH.church.contacts ?? []) {
      expect(churchContactSchema.parse(contact)).toEqual(contact);
    }
  });
});
