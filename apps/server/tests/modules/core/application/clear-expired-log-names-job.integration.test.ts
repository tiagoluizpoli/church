import { randomUUID } from 'node:crypto';
import { appConfig } from '@church/app-config';
import { assignmentAudit, identityAudit, securityLog } from '@church/db';
import { env } from '@church/env/server';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { asc } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCompositionRoot } from '@/main/di/composition-root';
import { emailTemplates } from '@/main/di/email-templates';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { buildChurch } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

/**
 * The yearly clean-up of spec #1545 (section 11): the names an Account
 * deletion left in the logs go once the entry is a year old, in every
 * Church, through the server's own Timed work.
 */

const NOW = parseInstant({ value: '2026-11-15T12:00:00Z' });
const A_DAY_UNDER_A_YEAR = new Date('2025-11-16T12:00:00Z');
const EXACTLY_A_YEAR = new Date('2025-11-15T12:00:00Z');
const OVER_A_YEAR = new Date('2025-11-14T12:00:00Z');
const CHURCH_A = '00000000-0000-4000-8000-00000000000a';
const CHURCH_B = '00000000-0000-4000-8000-00000000000b';
/** A batch smaller than the entries, so one run has to clear batch after batch. */
const SMALL_BATCH = 2;
const NAME = 'Maria Conta Excluída';

/** One run of the server's Timed work, with its jobs wired as in production. */
async function runTimedWork() {
  const root = createCompositionRoot({
    config: {
      ...appConfig,
      logNames: { ...appConfig.logNames, clearBatchSize: SMALL_BATCH },
    },
    objectStorage: new InMemoryObjectStorage(),
    emailSender: new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    }),
    webShell: { publicOrigin: env.CORS_ORIGIN, readIndexHtml: async () => '' },
  });
  const errors: string[] = [];
  await root.timedWork.runner.runDue({ logError: (line) => errors.push(line) });
  expect(errors).toEqual([]);
}

interface SeedEntryInput {
  churchId: string;
  timestamp: Date;
  /** A person still here: their link, and no name. */
  actorId?: string;
}

/** An entry in each of the three logs, named as an Account deletion leaves it. */
async function seedEntries({ churchId, timestamp, actorId }: SeedEntryInput) {
  const name = actorId ? null : NAME;
  await db.insert(identityAudit).values([
    {
      churchId,
      action: 'acceptance',
      actorId: actorId ?? null,
      actorName: name,
      correlationId: randomUUID(),
      timestamp,
    },
    {
      churchId,
      action: 'acceptance',
      actorId: actorId ?? null,
      subjectName: name,
      correlationId: randomUUID(),
      timestamp,
    },
  ]);
  await db.insert(securityLog).values({
    churchId,
    event: 'throttled',
    actorId: actorId ?? null,
    actorName: name,
    correlationId: randomUUID(),
    timestamp,
  });
  await db.insert(assignmentAudit).values({
    churchId,
    assignmentId: randomUUID(),
    actorId: actorId ?? null,
    actorName: name,
    action: 'created',
    timestamp,
  });
}

/** Every entry of the three logs, row for row, in a fixed order. */
async function allEntries() {
  return {
    identityAudit: await db
      .select()
      .from(identityAudit)
      .orderBy(asc(identityAudit.timestamp), asc(identityAudit.id)),
    securityLog: await db
      .select()
      .from(securityLog)
      .orderBy(asc(securityLog.timestamp), asc(securityLog.id)),
    assignmentAudit: await db
      .select()
      .from(assignmentAudit)
      .orderBy(asc(assignmentAudit.timestamp), asc(assignmentAudit.id)),
  };
}

/** The names each log still holds, per entry time, oldest first. */
async function namesLeft() {
  const {
    identityAudit: audits,
    securityLog: security,
    assignmentAudit: assignments,
  } = await allEntries();
  const at = (row: { timestamp: Date }) => row.timestamp.toISOString();
  return {
    identityAudit: audits.flatMap((row) =>
      [row.actorName, row.subjectName]
        .filter((name) => name !== null)
        .map((name) => `${at(row)} ${name}`),
    ),
    securityLog: security.flatMap((row) =>
      row.actorName === null ? [] : [`${at(row)} ${row.actorName}`],
    ),
    assignmentAudit: assignments.flatMap((row) =>
      row.actorName === null ? [] : [`${at(row)} ${row.actorName}`],
    ),
  };
}

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  await buildChurch({
    db,
    id: CHURCH_A,
    name: 'Igreja Alfa',
    slug: 'igreja-alfa',
    timezone: 'UTC',
  });
  await buildChurch({
    db,
    id: CHURCH_B,
    name: 'Igreja Beta',
    slug: 'igreja-beta',
    timezone: 'UTC',
  });
});

afterEach(() => {
  resetClock();
});

describe('the yearly clean-up of log names', () => {
  it('keeps a name a day under a year old, and clears it at exactly a year and over', async () => {
    for (const timestamp of [A_DAY_UNDER_A_YEAR, EXACTLY_A_YEAR, OVER_A_YEAR]) {
      await seedEntries({ churchId: CHURCH_A, timestamp });
    }

    await runTimedWork();

    const kept = `${A_DAY_UNDER_A_YEAR.toISOString()} ${NAME}`;
    expect(await namesLeft()).toEqual({
      identityAudit: [kept, kept],
      securityLog: [kept],
      assignmentAudit: [kept],
    });
  });

  it('clears more entries than one batch in one run, in every Church', async () => {
    for (const churchId of [CHURCH_A, CHURCH_B]) {
      for (let day = 0; day < SMALL_BATCH + 1; day++) {
        const timestamp = new Date(OVER_A_YEAR.getTime() - day * 86_400_000);
        await seedEntries({ churchId, timestamp });
      }
    }

    await runTimedWork();

    expect(await namesLeft()).toEqual({
      identityAudit: [],
      securityLog: [],
      assignmentAudit: [],
    });
  });

  it('touches nobody else’s entries, row for row', async () => {
    const otilia = randomUUID();
    await buildUser({
      db,
      id: otilia,
      name: 'Otília Prado',
      email: 'otilia@logs.test',
    });
    for (const timestamp of [A_DAY_UNDER_A_YEAR, OVER_A_YEAR]) {
      await seedEntries({ churchId: CHURCH_B, timestamp, actorId: otilia });
    }
    await seedEntries({ churchId: CHURCH_B, timestamp: A_DAY_UNDER_A_YEAR });
    const before = await allEntries();

    await runTimedWork();

    expect(await allEntries()).toEqual(before);
  });
});
