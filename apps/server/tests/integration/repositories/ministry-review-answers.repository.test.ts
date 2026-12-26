import { ministry } from '@church/db';
import { inArray, type SQL } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  MinistryReviewAnswer,
  MinistryRowCondition,
} from '@/modules/core/domain/contracts/infrastructure/ministry-review-answer';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { buildChurch } from '@/seeds/builders/church';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
} from '@/tests/scheduling-reshape/setup';
import { adminAccess } from '@/tests/test-support/list-access';

const db = schedulingTestDb;
const CHURCH = '43333333-3333-4333-8333-333333333333' as ChurchId;

const visibleTo = {
  access: adminAccess({ churchId: CHURCH }),
  permission: 'core:ministries.view',
};

/** A Module answer flagging the Ministries with these names. */
function flagging(...names: string[]): MinistryReviewAnswer {
  return {
    module: 'scheduling',
    needsReview: () =>
      inArray(ministry.name, names) as SQL as unknown as MinistryRowCondition,
  };
}

async function seedMinistries() {
  await buildChurch({
    db,
    id: CHURCH,
    name: 'answers',
    slug: 'answers',
    timezone: 'UTC',
  });
  const rows = await db
    .insert(ministry)
    .values(
      ['Alpha', 'Beta', 'Gamma', 'Delta'].map((name) => ({
        churchId: CHURCH,
        name,
      })),
    )
    .returning({ id: ministry.id, name: ministry.name });
  return new Map(rows.map((row) => [row.name, row.id as MinistryId]));
}

function names(ministries: { name: string }[]) {
  return ministries.map(({ name }) => name);
}

beforeEach(async () => {
  await resetSchedulingPhase3Db();
});

describe('DrizzleMinistryRepository with review answers', () => {
  it('counts, filters and flags the rows any answer flags', async () => {
    const ids = await seedMinistries();
    const repository = new DrizzleMinistryRepository({
      db,
      reviewAnswers: [flagging('Beta'), flagging('Delta')],
    });

    const all = await repository.listPage({
      modulesOn: ['scheduling'],
      churchId: CHURCH,
      visibleTo,
      status: 'any',
      limit: 10,
    });
    expect(all.counts).toEqual({ total: 4, review: 2, noSectors: 4 });

    const review = await repository.listPage({
      modulesOn: ['scheduling'],
      churchId: CHURCH,
      visibleTo,
      status: 'review',
      limit: 1,
    });
    expect(names(review.ministries)).toEqual(['Beta']);
    expect(review.nextCursor).toBeDefined();
    const next = await repository.listPage({
      modulesOn: ['scheduling'],
      churchId: CHURCH,
      visibleTo,
      status: 'review',
      cursor: review.nextCursor,
      limit: 1,
    });
    expect(names(next.ministries)).toEqual(['Delta']);

    const flagged = await repository.listNeedingReviewIds({
      modulesOn: ['scheduling'],
      churchId: CHURCH,
      ministryIds: [...ids.values()],
    });
    expect(new Set(flagged)).toEqual(
      new Set([ids.get('Beta'), ids.get('Delta')]),
    );
  });

  it.each([
    ['no Module answers', []],
    ['the Module that answers is off', [flagging('Beta')]],
  ])('flags nothing when %s', async (_, reviewAnswers) => {
    const ids = await seedMinistries();
    const repository = new DrizzleMinistryRepository({ db, reviewAnswers });

    const all = await repository.listPage({
      modulesOn: [],
      churchId: CHURCH,
      visibleTo,
      status: 'any',
      limit: 10,
    });
    expect(all.counts.review).toBe(0);
    const review = await repository.listPage({
      modulesOn: [],
      churchId: CHURCH,
      visibleTo,
      status: 'review',
      limit: 10,
    });
    expect(review.ministries).toEqual([]);
    expect(
      await repository.listNeedingReviewIds({
        modulesOn: [],
        churchId: CHURCH,
        ministryIds: [...ids.values()],
      }),
    ).toEqual([]);
  });
});
