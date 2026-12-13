import { db, user } from '@church/db';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { runRolledBack } from './rolled-back-case';
import { truncateAll } from '@/tests/integration/repositories/setup';

const EMAIL = 'rolled-back@authorization-matrix.test';

function insertUser(id: string) {
  return db.insert(user).values({ id, name: id, email: EMAIL });
}

async function usersByEmail(): Promise<string[]> {
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, EMAIL))
    .orderBy(user.id);
  return rows.map(({ id }) => id);
}

class Refused extends Error {}

beforeEach(async () => {
  await truncateAll();
});

describe('a rolled-back matrix case', () => {
  it('sees its own writes, committed or not, and leaves none behind', async () => {
    const seen = await runRolledBack({
      pool: db.$client,
      run: async () => {
        await db.transaction(async (tx) => {
          await tx.insert(user).values({ id: 'u1', name: 'u1', email: EMAIL });
        });
        return await usersByEmail();
      },
    });

    expect(seen).toEqual(['u1']);
    expect(await usersByEmail()).toEqual([]);
  });

  it("undoes only a refused app transaction, keeping the case's earlier writes", async () => {
    const seen = await runRolledBack({
      pool: db.$client,
      run: async () => {
        await db.transaction(async (tx) => {
          await tx.insert(user).values({ id: 'u1', name: 'u1', email: EMAIL });
        });
        await expect(
          db.transaction(async (tx) => {
            await tx.delete(user).where(eq(user.id, 'u1'));
            throw new Refused();
          }),
        ).rejects.toBeInstanceOf(Refused);
        return await usersByEmail();
      },
    });

    expect(seen).toEqual(['u1']);
  });

  it('keeps working after a write outside a transaction fails', async () => {
    const seen = await runRolledBack({
      pool: db.$client,
      run: async () => {
        await insertUser('u1');
        await expect(insertUser('u1')).rejects.toThrow();
        return await usersByEmail();
      },
    });

    expect(seen).toEqual(['u1']);
    expect(await usersByEmail()).toEqual([]);
  });
});
