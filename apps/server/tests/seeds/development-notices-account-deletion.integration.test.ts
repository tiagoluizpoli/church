import { accessGrant, notification, user } from '@church/db';
import { parseCalendarDay } from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { runSeedRecipe } from '@/seeds/recipe';
import { createDevelopmentRecipe } from '@/seeds/recipes/development';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import {
  type AccountDeletionApp,
  startAccountDeletionApp,
} from '@/tests/test-support/account-deletion-app';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

/** The development seed's notices are cleaned as the app's own are (#1940). */

const ANCHOR = parseCalendarDay({ value: '2026-03-15' });

let server: AccountDeletionApp;

const storedNotices = () =>
  testDb.select().from(notification).orderBy(asc(notification.id));

/** Every seeded person some notice's data names, with the notices that do. */
async function peopleNamedInNotices() {
  const notices = await storedNotices();
  const people = await testDb
    .select({ id: user.id, name: user.name })
    .from(user)
    .orderBy(asc(user.id));
  return people
    .map((person) => ({
      ...person,
      notices: notices.filter(({ data }) =>
        JSON.stringify(data).includes(person.name),
      ),
    }))
    .filter(({ notices: naming }) => naming.length > 0);
}

beforeAll(async () => {
  server = await startAccountDeletionApp();
  await truncateAll();
  await runSeedRecipe({
    db: testDb,
    recipe: createDevelopmentRecipe({
      anchor: ANCHOR,
      objectStorage: new InMemoryObjectStorage(),
    }),
  });
}, 120_000);

afterAll(async () => {
  await server.app.close();
});

describe('the notices of the development seed', () => {
  it('record every person they name', async () => {
    const people = await peopleNamedInNotices();

    expect(people.length).toBeGreaterThan(0);
    const unrecorded = people.flatMap(({ id, name, notices }) =>
      notices
        .filter(
          ({ namedPeople }) => !namedPeople.some(({ userId }) => userId === id),
        )
        .map(({ kind }) => `${kind} names ${name}`),
    );
    expect(unrecorded).toEqual([]);
  });

  it('keep no name and no words of a person who deletes their account', async () => {
    const owners = await testDb
      .select({ userId: accessGrant.userId })
      .from(accessGrant)
      .where(eq(accessGrant.role, 'owner'))
      .orderBy(asc(accessGrant.id));
    const ownerIds = new Set(owners.map(({ userId }) => userId));
    // An Owner's deletion is refused until they hand the Church over.
    const leaving = (await peopleNamedInNotices()).filter(
      ({ id }) => !ownerIds.has(id),
    );
    expect(leaving.length).toBeGreaterThan(0);

    for (const { id, name } of leaving) {
      const theirs = (await storedNotices()).flatMap((notice) =>
        notice.namedPeople
          .filter(({ userId }) => userId === id)
          .map(({ words }) => ({ noticeId: notice.id, words })),
      );
      const outcome =
        await server.root.operatorAccountDeletion.deleteAccountByOperator({
          userId: UserId.from(id),
          deletedChurchIds: [],
        });
      expect(outcome.kind, name).toBe('deleted');

      const left = await storedNotices();
      expect(JSON.stringify(left)).not.toContain(name);
      expect(JSON.stringify(left)).not.toContain(id);
      for (const { noticeId, words } of theirs) {
        const data = left.find((notice) => notice.id === noticeId)?.data ?? {};
        for (const field of words) expect(data).not.toHaveProperty(field);
      }
    }
  });
});
