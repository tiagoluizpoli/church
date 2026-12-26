import { organization, outboxMessage } from '@church/db';
import { toDate } from '@lunalabs/time';
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import type {
  DescribeOneInput,
  RetentionStatusInput,
  WarningLineInput,
  WarningLinesInput,
} from './retention-status.types';
import { buildRetentionDeletionShares } from '@/main/di/retention-deletion-shares';
import { RETENTION_SHARES } from '@/main/di/retention-shares';
import { RETENTION_WARNING_KINDS } from '@/modules/billing/domain/billing-notification-kinds';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import type { OffModuleRecord } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import { decideRetention } from '@/modules/core/domain/services/retention/retention-rule';
import {
  parseRetentionMonths,
  parseRetentionPaused,
} from '@/modules/core/domain/services/retention/retention-settings';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import { DrizzleSchedulingRetentionRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-retention.repository';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';

const BATCH = 100;

/**
 * The retention dry run (spec #1555): every Church with a paid Module off, its
 * dates, each warning's marks, and the rows a deletion running now would take.
 * Read-only: it writes nothing, not even an Operator Action, and names no person.
 */
export async function retentionStatus({
  db,
  at,
}: RetentionStatusInput): Promise<string[]> {
  const settings = new DrizzleRuntimeConfigurationRepository({ db });
  const stored = await settings.findModuleRetentionSettings({});
  const { months, isInvalid } = parseRetentionMonths({ stored: stored.months });
  const { paused, isUnreadable } = parseRetentionPaused({
    stored: stored.paused,
  });
  const lines: string[] = [
    `Retention period: ${months} months${isInvalid ? ' (module_retention_months unusable: the default)' : ''}`,
    `Paused: ${paused ? 'yes' : 'no'}${isUnreadable ? ' (module_retention_paused unreadable: paused)' : ''}`,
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
          months,
          paused,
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
      lines.push(
        ...(await warningLines({ db, candidate, marks: record.retention })),
      );
    }
  } else {
    const { clock, next } = decision;
    lines.push(`  deletion day: ${clock.deletesFrom}`);
    if (clock.dropsMarks) {
      lines.push('  a longer period moved the day: its warnings start again');
    }
    lines.push(...(await warningLines({ db, candidate, marks: clock.marks })));
    const step = next.step === 'paused' ? next.held : next;
    const due =
      step.step === 'wait'
        ? `waits: ${step.reason}`
        : step.step === 'queue-warning'
          ? `would queue the ${step.warning} warning, naming ${step.deletionOn}`
          : 'would delete';
    lines.push(`  ${next.step === 'paused' ? 'paused; held: ' : ''}${due}`);
  }
  const share = buildRetentionDeletionShares({
    schedulingRetentionRepository: new DrizzleSchedulingRetentionRepository({
      db,
    }),
    outboxRepository: new DrizzleOutboxRepository({ db }),
  }).find((built) => built.module === module);
  if (!share) return lines;
  const rows = await new DrizzleUnitOfWork({ db }).runWith({
    work: (tx) => share.count({ churchId, at, tx }),
    isolationLevel: 'repeatable read',
    accessMode: 'read only',
  });
  lines.push(
    '  rows a deletion running now would take (more Events end before the real day):',
    ...Object.entries(rows).map(([step, taken]) => `    ${step}: ${taken}`),
  );
  return lines;
}

async function warningLines(input: WarningLinesInput): Promise<string[]> {
  return [
    await warningLine({ ...input, warning: 'first' }),
    await warningLine({ ...input, warning: 'last' }),
  ];
}

async function warningLine({
  db,
  candidate,
  warning,
  marks,
}: WarningLineInput): Promise<string> {
  const { churchId, module } = candidate;
  const queuedAt =
    warning === 'first' ? marks.firstQueuedAt : marks.lastQueuedAt;
  const warnedAt =
    warning === 'first' ? marks.firstWarnedAt : marks.lastWarnedAt;
  if (warnedAt)
    return `  ${warning} warning: counted ${warnedAt} (queued ${queuedAt})`;
  if (!queuedAt) return `  ${warning} warning: not queued`;
  // Only the Owner's bell counts a warning; a Finance copy failing doesn't.
  const owners = await new DrizzleUnitOfWork({ db }).run((tx) =>
    new DrizzleBillingAudienceRepository({ db }).listOwners({ churchId, tx }),
  );
  const [failed] =
    owners.length === 0
      ? [undefined]
      : await db
          .select({ copies: count() })
          .from(outboxMessage)
          .where(
            and(
              eq(outboxMessage.churchId, churchId),
              eq(outboxMessage.status, 'failed'),
              sql`${outboxMessage.payload}->>'kind' = ${RETENTION_WARNING_KINDS[warning]}`,
              sql`${outboxMessage.payload}->'data'->>'module' = ${module}`,
              // Only the attempt still marked queued: an older one's failure is past.
              sql`(${outboxMessage.payload}->'data'->>'queuedAt')::timestamptz = ${toDate({ instant: queuedAt })}`,
              inArray(sql`${outboxMessage.payload}->'to'->>'userId'`, owners),
              sql`${outboxMessage.channelOutcomes}->>'inbox' is distinct from 'delivered'`,
            ),
          );
  return failed?.copies
    ? `  ${warning} warning failed, not stored (queued ${queuedAt})`
    : `  ${warning} warning: queued ${queuedAt}, not counted yet`;
}
