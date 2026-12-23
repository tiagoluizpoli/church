import { organization, outboxMessage } from '@church/db';
import { toDate } from '@lunalabs/time';
import { and, count, eq, sql } from 'drizzle-orm';
import type {
  DescribeOneInput,
  RetentionStatusInput,
  WarningLineInput,
} from './retention-status.types';
import { PERSON_DATA_DECLARATIONS } from '@/main/di/person-data';
import { RETENTION_SHARES } from '@/main/di/retention-shares';
import { RETENTION_WARNING_KINDS } from '@/modules/billing/domain/billing-notification-kinds';
import type { OffModuleRecord } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import { decideRetention } from '@/modules/core/domain/services/retention/retention-rule';
import {
  parseRetentionMonths,
  parseRetentionPaused,
} from '@/modules/core/domain/services/retention/retention-settings';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';

const BATCH = 100;

/**
 * The retention dry run (spec #1555): every Church with a paid Module off, its
 * dates, each warning's marks, and how many rows each of its tables holds that
 * a deletion would take. Read-only: it writes nothing, not even an Operator
 * Action, and names no person.
 */
export async function retentionStatus({
  db,
  at,
}: RetentionStatusInput): Promise<string[]> {
  const settings = new DrizzleRuntimeConfigurationRepository({ db });
  const months = parseRetentionMonths({
    stored: await settings.findModuleRetentionMonths({}),
  });
  const pause = parseRetentionPaused({
    stored: await settings.findModuleRetentionPaused({}),
  });
  const lines: string[] = [
    `Retention period: ${months.months} months${months.isInvalid ? ' (module_retention_months unusable: the default)' : ''}`,
    `Paused: ${pause.paused ? 'yes' : 'no'}${pause.isUnreadable ? ' (module_retention_paused unreadable: paused)' : ''}`,
  ];
  const repository = new DrizzleChurchModuleRepository({ db });
  let after: OffModuleRecord | undefined;
  let listed = 0;
  do {
    const batch = await repository.listOff({ limit: BATCH, after });
    for (const candidate of batch) {
      lines.push(
        ...(await describeOne({
          db,
          candidate,
          months: months.months,
          paused: pause.paused,
          at,
        })),
      );
    }
    listed += batch.length;
    after = batch.at(-1);
  } while (after);
  if (listed === 0) lines.push('No Church has a paid Module off.');
  return lines;
}

async function describeOne({
  db,
  candidate,
  months,
  paused,
  at,
}: DescribeOneInput): Promise<string[]> {
  const { churchId, module, timeZone, record } = candidate;
  const [church] = await db
    .select({ slug: organization.slug })
    .from(organization)
    .where(eq(organization.id, churchId));
  const decision = decideRetention({
    hasShare: RETENTION_SHARES.some((share) => share.module === module),
    record,
    months,
    paused,
    timeZone,
    at,
  });
  const lines = [
    '',
    `Church ${church?.slug ?? '?'} (${churchId}), Module ${module}`,
    `  off since: ${record.changedAt}`,
  ];
  if (decision.status === 'skipped') {
    lines.push(`  skipped: ${decision.reason}`);
    if (decision.reason === 'already-deleted') {
      lines.push(`  data deleted at: ${record.dataDeletedAt}`);
    }
  } else {
    const { clock, next } = decision;
    lines.push(`  deletion day: ${clock.deletionOn}`);
    lines.push(`  deletes from: ${clock.deletesFrom}`);
    if (clock.dropsMarks) {
      lines.push('  a longer period moved the day: its warnings start again');
    }
    for (const warning of ['first', 'last'] as const) {
      lines.push(
        await warningLine({
          db,
          candidate,
          warning,
          dropped: clock.dropsMarks,
        }),
      );
    }
    const step = next.step === 'paused' ? next.held : next;
    const now =
      step.step === 'wait'
        ? `waits: ${step.reason}`
        : step.step === 'queue-warning'
          ? `would queue the ${step.warning} warning, naming ${step.deletionOn}`
          : 'would delete (not in this version: nothing is deleted)';
    lines.push(`  ${next.step === 'paused' ? 'paused; held: ' : ''}${now}`);
  }
  lines.push('  rows a deletion would take:');
  const tables = PERSON_DATA_DECLARATIONS.filter(
    (declaration) => declaration.module === module,
  ).flatMap(({ tables: owned }) =>
    owned.filter(({ retention }) => retention === 'delete'),
  );
  if (tables.length === 0) lines.push('    none: no table is marked delete');
  for (const { table } of tables) {
    const result = await db.execute<{ rows: number }>(
      sql`select count(*)::int as rows from ${sql.identifier(table)} where church_id = ${churchId}`,
    );
    lines.push(`    ${table}: ${result.rows[0]?.rows ?? 0}`);
  }
  return lines;
}

async function warningLine({
  db,
  candidate,
  warning,
  dropped,
}: WarningLineInput): Promise<string> {
  const { churchId, record } = candidate;
  const marks = record.retention;
  const mine = marks.from === record.changedAt && !dropped;
  const queuedAt = mine
    ? warning === 'first'
      ? marks.firstQueuedAt
      : marks.lastQueuedAt
    : null;
  const warnedAt = mine
    ? warning === 'first'
      ? marks.firstWarnedAt
      : marks.lastWarnedAt
    : null;
  const [failed] = await db
    .select({ copies: count() })
    .from(outboxMessage)
    .where(
      and(
        eq(outboxMessage.churchId, churchId),
        eq(outboxMessage.status, 'failed'),
        sql`${outboxMessage.payload}->>'kind' = ${RETENTION_WARNING_KINDS[warning]}`,
        sql`(${outboxMessage.payload}->'data'->>'offSince')::timestamptz = ${toDate({ instant: record.changedAt })}`,
      ),
    );
  const state = warnedAt
    ? `counted ${warnedAt} (queued ${queuedAt})`
    : queuedAt
      ? `queued ${queuedAt}, not counted yet`
      : 'not queued';
  const failures = failed?.copies
    ? `; ${failed.copies} cop${failed.copies === 1 ? 'y' : 'ies'} failed for good`
    : '';
  return `  ${warning} warning: ${state}${failures}`;
}
