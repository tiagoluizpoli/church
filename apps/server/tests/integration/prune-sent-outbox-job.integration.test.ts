import { appConfig } from '@church/app-config';
import { notification, outboxMessage } from '@church/db';
import { PruneSentOutboxJob } from '@lunalabs/notifications';
import {
  addMilliseconds,
  type Instant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { TimedWorkRunner } from '@lunalabs/timed-work';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { testDb, truncateAll } from './repositories/setup';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleTimedJobRepository } from '@/modules/core/infrastructure/repositories/drizzle-timed-job.repository';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';

let fixture: TwoChurchIdentityFixture;

beforeEach(async () => {
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db: testDb });
});

/** The clean-up job on the runner, as the server wires them. */
function buildRunner(): TimedWorkRunner {
  return new TimedWorkRunner({
    jobs: [
      new PruneSentOutboxJob({
        outboxRepository: new DrizzleOutboxRepository({ db: testDb }),
        policy: appConfig.outbox,
      }),
    ],
    repository: new DrizzleTimedJobRepository({ db: testDb }),
    runLimitMs: appConfig.timedWork.runLimitMs,
    backoffCapMinutes: appConfig.timedWork.backoffCapMinutes,
    reportAfterFailures: appConfig.timedWork.reportAfterFailures,
    errorReporter: testErrorReporter,
  });
}

/** The clean-up never fails here, so no job line is expected. */
const logError = () => undefined;

describe('PruneSentOutboxJob — sent row retention (#1487 P21, integration)', () => {
  const at = '2026-11-02T12:00:00.000Z' as Instant;
  const { sentRetentionMs } = appConfig.outbox;
  const ago = (ms: number) =>
    toDate({ instant: addMilliseconds({ instant: at, milliseconds: -ms }) });

  beforeEach(() => {
    setTestClock({ instant: at });
  });

  afterEach(() => {
    resetClock();
  });

  interface SeedRowInput {
    status: 'sent' | 'failed';
    sentAt: Date;
    kind?: 'notification' | 'invitation.chained';
    payload?: Record<string, unknown>;
  }

  async function seedRow({
    status,
    sentAt,
    kind = 'notification',
    payload = { kind: 'schedule_published' },
  }: SeedRowInput): Promise<string> {
    const [row] = await testDb
      .insert(outboxMessage)
      .values({
        churchId: fixture.churchA.id,
        kind,
        payload,
        status,
        sentAt,
        scheduledFor: sentAt,
        correlationId: 'retention',
      })
      .returning({ id: outboxMessage.id });
    if (!row) throw new Error('outbox insert failed');
    return row.id;
  }

  async function remainingIds(): Promise<string[]> {
    const rows = await testDb
      .select({ id: outboxMessage.id })
      .from(outboxMessage);
    return rows.map(({ id }) => id).sort();
  }

  it('deletes sent rows past the retention that no notification or invitation needs', async () => {
    const old = ago(sentRetentionMs + 1);
    const expired = await seedRow({ status: 'sent', sentAt: old });
    const inInbox = await seedRow({ status: 'sent', sentAt: old });
    await testDb.insert(notification).values({
      userId: fixture.adminA,
      churchId: fixture.churchA.id,
      kind: 'schedule_published',
      data: {},
      sourceOutboxId: inInbox,
    });
    const recent = await seedRow({
      status: 'sent',
      sentAt: ago(sentRetentionMs - 1),
    });
    const failed = await seedRow({ status: 'failed', sentAt: old });
    // The invitation lists read an offer's delivery from its outbox rows.
    const invitationEmail = await seedRow({
      status: 'sent',
      sentAt: old,
      kind: 'invitation.chained',
      payload: { ministryInvitationId: crypto.randomUUID() },
    });

    await buildRunner().runDue({ logError });

    expect(await remainingIds()).toEqual(
      [inInbox, recent, failed, invitationEmail].sort(),
    );
    expect(await remainingIds()).not.toContain(expired);
  });

  it('prunes at most once an hour, not on every poll', async () => {
    const runner = buildRunner();
    await runner.runDue({ logError });
    const expired = await seedRow({
      status: 'sent',
      sentAt: ago(sentRetentionMs + 1),
    });

    await runner.runDue({ logError });
    expect(await remainingIds()).toEqual([expired]);

    setTestClock({
      instant: addMilliseconds({ instant: at, milliseconds: 60 * 60 * 1000 }),
    });
    await runner.runDue({ logError });
    expect(await remainingIds()).toEqual([]);
  });

  it('waits a full hour after its last success, even across a restart', async () => {
    await buildRunner().runDue({ logError });
    const expired = await seedRow({
      status: 'sent',
      sentAt: ago(sentRetentionMs + 1),
    });

    setTestClock({
      instant: addMilliseconds({ instant: at, milliseconds: 59 * 60 * 1000 }),
    });
    await buildRunner().runDue({ logError });
    expect(await remainingIds()).toEqual([expired]);

    setTestClock({
      instant: addMilliseconds({ instant: at, milliseconds: 60 * 60 * 1000 }),
    });
    await buildRunner().runDue({ logError });
    expect(await remainingIds()).toEqual([]);
  });
});
