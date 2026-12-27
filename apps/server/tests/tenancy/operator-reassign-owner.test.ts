import {
  accessGrant,
  identityAudit,
  operatorAction,
  outboxMessage,
  ownershipTransfer,
} from '@church/db';
import {
  addMilliseconds,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { and, asc, eq, isNull } from 'drizzle-orm';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { DrizzleOwnershipTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-ownership-transfer.repository';
import { ensurePlatformOperator } from '@/scripts/ensure-platform-operator';
import { runOperatorCommand } from '@/scripts/operator';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { operatorBilling } from '@/tests/test-support/operator-billing';
import { testOwnershipTransferManager } from '@/tests/test-support/ownership-transfer-manager';

/** `operator reassign-owner` (#2015): the Platform Operator gives a Church a new Owner. */

const CHURCH = '00000000-0000-4000-8000-00000000000a';
const NOW = parseInstant({ value: '2026-11-15T12:00:00Z' });
const DAY_MS = 24 * 60 * 60 * 1000;
const REASON = 'Test: the Owner is gone for good';

const reassigner = testOwnershipTransferManager({
  db,
  authorityManager: {} as never,
});

let operatorId: string;
let log: MockInstance;

const emailOf = (key: string) => `${key}@reassign.test`;

const giveRole = (userId: string, role: string) =>
  db.insert(accessGrant).values({ churchId: CHURCH, userId, role });

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
  ({ id: operatorId } = await ensurePlatformOperator({ db }));
  await buildChurch({
    db,
    id: CHURCH,
    name: 'Igreja da Paz',
    slug: 'igreja-da-paz',
    timezone: 'America/Sao_Paulo',
  });
  for (const key of ['olga', 'ada', 'pat']) {
    await buildUser({ db, id: key, name: `${key} Silva`, email: emailOf(key) });
    await buildChurchMembership({
      db,
      id: `m-${key}`,
      churchId: CHURCH,
      userId: key,
      accessLevel: 'member',
    });
  }
  // Somebody with an account, in no Church.
  await buildUser({ db, id: 'nora', name: 'nora', email: emailOf('nora') });
  await giveRole('olga', 'owner');
  await giveRole('ada', 'admin');
});

afterEach(() => {
  log.mockRestore();
  resetClock();
});

interface ReassignInput {
  church?: string;
  email?: string;
  extra?: string[];
}

const reassign = ({
  church = 'igreja-da-paz',
  email = emailOf('pat'),
  extra = [],
}: ReassignInput = {}) =>
  runOperatorCommand({
    db,
    billing: operatorBilling,
    ownerReassigner: reassigner,
    argv: [
      'reassign-owner',
      '--environment',
      'staging',
      '--church',
      church,
      '--email',
      email,
      '--reason',
      REASON,
      ...extra,
    ],
    connected: {
      environment: 'staging',
      database: 'church_staging',
      role: 'church_staging',
    },
  });

const confirmed = (input: ReassignInput = {}) =>
  reassign({ ...input, extra: ['--confirm'] });

const printed = () => log.mock.calls.map(([line]) => line);

/** Olga asks to hand the Church to Ada, in a day. */
const startPending = () =>
  new DrizzleUnitOfWork({ db }).run((tx) =>
    new DrizzleOwnershipTransferRepository({ db }).saveStart({
      churchId: CHURCH as never,
      requestedById: UserId.from('olga'),
      receiverId: UserId.from('ada'),
      actorId: UserId.from('olga'),
      requestedAt: NOW,
      effectiveAt: addMilliseconds({ instant: NOW, milliseconds: DAY_MS }),
      tx,
    }),
  );

/** Everything the command may write. */
async function stored() {
  const grants = await db
    .select()
    .from(accessGrant)
    .where(
      and(eq(accessGrant.churchId, CHURCH), isNull(accessGrant.ministryId)),
    );
  const queued = await db.select().from(outboxMessage);
  return {
    roles: grants.map(({ userId, role }) => `${userId} ${role}`).toSorted(),
    transfers: await db
      .select()
      .from(ownershipTransfer)
      .orderBy(asc(ownershipTransfer.effectiveAt), asc(ownershipTransfer.id)),
    actions: await db.select().from(operatorAction),
    audits: await db.select().from(identityAudit),
    told: queued
      .map(({ payload }) => payload as { kind: string; to: { userId: string } })
      .map(({ kind, to }) => `${kind} ${to.userId}`)
      .toSorted(),
  };
}

describe('operator reassign-owner', () => {
  it('without --confirm prints the Church and both Owners, and changes nothing', async () => {
    await startPending();
    const before = await stored();

    await reassign();

    expect(printed()).toEqual([
      'Preview: nothing changed. Run again with --confirm to change the Owner.',
      'Church: Igreja da Paz (igreja-da-paz).',
      'Owner now: olga Silva <olga@reassign.test>, then a ChurchAdmin.',
      'Owner after: pat Silva <pat@reassign.test>.',
      'The pending Ownership Transfer will be cancelled.',
    ]);
    expect(await stored()).toEqual(before);
  });

  it('with --confirm moves the Owner role at once, tells both people and leaves its Operator Action', async () => {
    await confirmed({ email: 'PAT@reassign.test' });

    const { roles, transfers, actions, audits, told } = await stored();
    expect(roles).toEqual(['ada admin', 'olga admin', 'pat owner']);
    const at = toDate({ instant: NOW });
    expect(transfers).toEqual([
      expect.objectContaining({
        requestedById: 'olga',
        receiverId: 'pat',
        effectiveAt: at,
        completedAt: at,
        cancelledAt: null,
      }),
    ]);
    expect(told).toEqual([
      'ownership_transfer_completed olga',
      'ownership_transfer_completed pat',
      'ownership_transfer_completed_email olga',
    ]);
    expect(actions).toEqual([
      {
        id: expect.any(String),
        at,
        operatorId,
        churchId: CHURCH,
        churchName: 'Igreja da Paz',
        kind: 'owner_reassigned',
        reason: REASON,
        before: {},
        after: { ownershipTransferId: transfers[0]?.id },
      },
    ]);
    // The previous Owner asked for nothing: the audit names who did.
    expect(audits.map(({ action, actorId }) => [action, actorId])).toEqual(
      expect.arrayContaining([
        ['ownership_transfer_started', operatorId],
        ['ownership_transfer_completed', operatorId],
      ]),
    );
    expect(printed()).toEqual([
      'Owner changed.',
      'Church: Igreja da Paz (igreja-da-paz).',
      'Owner before: olga Silva <olga@reassign.test>, then a ChurchAdmin.',
      'Owner now: pat Silva <pat@reassign.test>.',
    ]);
  });

  it('takes the Admin role away from an Admin who becomes the Owner', async () => {
    await confirmed({ email: emailOf('ada') });

    expect((await stored()).roles).toEqual(['ada owner', 'olga admin']);
  });

  it.each([
    'pat',
    'ada',
  ])('cancels a pending transfer to ada, giving the Church to %s', async (key) => {
    const pending = await startPending();

    await confirmed({ email: emailOf(key) });

    const { roles, transfers, actions, told } = await stored();
    expect(roles).toContain(`${key} owner`);
    expect(roles.filter((held) => held.endsWith(' owner'))).toHaveLength(1);
    expect(transfers.find(({ id }) => id === pending.id)).toMatchObject({
      completedAt: null,
      cancelledAt: toDate({ instant: NOW }),
      cancelReason: 'owner_changed',
    });
    expect(told).toEqual(
      expect.arrayContaining([
        'ownership_transfer_cancelled ada',
        'ownership_transfer_cancelled olga',
        `ownership_transfer_completed ${key}`,
      ]),
    );
    expect(actions[0]?.before).toEqual({
      cancelledOwnershipTransferId: pending.id,
    });
  });

  it('run twice changes the Owner once', async () => {
    await confirmed();
    const after = await stored();

    await expect(confirmed()).rejects.toThrow(/is the Owner already/);

    expect(await stored()).toEqual(after);
  });

  it('run twice at the same time changes the Owner once', async () => {
    const runs = await Promise.allSettled([confirmed(), confirmed()]);

    expect(runs.map(({ status }) => status).toSorted()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    const { roles, actions } = await stored();
    expect(roles).toEqual(['ada admin', 'olga admin', 'pat owner']);
    expect(actions).toHaveLength(1);
  });

  it.each([
    ['an unknown Church', { church: 'no-such-church' }, /Church not found/],
    [
      'somebody who is not a member',
      { email: emailOf('nora') },
      /is a member of this Church/,
    ],
    [
      'an email with no account',
      { email: 'nobody@reassign.test' },
      /is a member of this Church/,
    ],
    [
      'the Owner themselves',
      { email: emailOf('olga') },
      /is the Owner already/,
    ],
    ['an unknown flag', { extra: ['--force'] }, /not a flag of this command/],
  ])('refuses %s, changing nothing', async (_case, input: ReassignInput, message) => {
    await startPending();
    const before = await stored();
    const extra = ['--confirm', ...(input.extra ?? [])];

    await expect(reassign({ ...input, extra })).rejects.toThrow(message);

    expect(await stored()).toEqual(before);
  });

  it('refuses a Church whose first ChurchAdmin was not admitted', async () => {
    await db.delete(accessGrant).where(eq(accessGrant.churchId, CHURCH));

    await expect(confirmed()).rejects.toThrow(/has no Owner yet/);

    expect((await stored()).roles).toEqual([]);
  });
});
