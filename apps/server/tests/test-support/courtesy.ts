import { courtesyPeriod, operatorAction, outboxMessage } from '@church/db';
import { asc } from 'drizzle-orm';
import { vi } from 'vitest';
import { runOperatorCommand } from '@/scripts/operator';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { operatorBilling } from '@/tests/test-support/operator-billing';
import type { UserHeaderApp } from '@/tests/test-support/user-header-app';

export const COURTESY_REASON = 'Test: partner church pilot';

/** The operator command's printed lines on staging; a refusal rejects, as exit 1 would. */
export async function operator(...argv: string[]): Promise<string[]> {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    await runOperatorCommand({
      db,
      billing: operatorBilling,
      argv,
      connected: {
        environment: 'staging',
        database: 'church_staging',
        role: 'church_staging',
      },
    });
    return log.mock.calls.map(([line]) => String(line));
  } finally {
    log.mockRestore();
  }
}

export interface CourtesyCommandOptions {
  confirm?: boolean;
  reason?: string;
}

/** grant-courtesy and end-courtesy for the Church `slug`, confirmed unless told. */
export function courtesyCommands(slug: string) {
  const run = (
    command: string,
    flag: string,
    value: string | undefined,
    { confirm = true, reason = COURTESY_REASON }: CourtesyCommandOptions = {},
  ) =>
    operator(
      command,
      '--environment',
      'staging',
      '--church',
      slug,
      ...(value === undefined ? [] : [flag, value]),
      '--reason',
      reason,
      ...(confirm ? ['--confirm'] : []),
    );
  return {
    grant: (until?: string, options?: CourtesyCommandOptions) =>
      run('grant-courtesy', '--until', until, options),
    end: (on?: string, options?: CourtesyCommandOptions) =>
      run('end-courtesy', '--on', on, options),
  };
}

/** Every Courtesy period, oldest first: its last day and whether its notice went. */
export async function courtesyPeriods() {
  const rows = await db
    .select()
    .from(courtesyPeriod)
    .orderBy(asc(courtesyPeriod.startedAt));
  return rows.map(({ until, endingNoticeSentAt }) => ({
    until: until?.toISOString().slice(0, 10) ?? null,
    noticeSent: endingNoticeSentAt !== null,
  }));
}

/** The Courtesy Operator Actions, oldest first. */
export async function courtesyActions() {
  const rows = await db
    .select()
    .from(operatorAction)
    .orderBy(asc(operatorAction.at));
  return rows
    .filter(({ kind }) => kind.startsWith('courtesy_'))
    .map(({ kind, before, after, reason, churchId, churchName }) => ({
      kind,
      before,
      after,
      reason,
      churchId,
      churchName,
    }));
}

/** The Notifications queued of `kind`, by recipient. */
export async function queued(kind: string) {
  const rows = await db.select().from(outboxMessage);
  return rows.flatMap(({ payload }) => {
    const message = payload as {
      to: { userId: string };
      kind: string;
      data: Record<string, unknown>;
    };
    return message.kind === kind
      ? [{ to: message.to.userId, data: message.data }]
      : [];
  });
}

/** Every Courtesy ending email the outbox sent, once drained: to whom, its subject and text. */
export async function courtesyEmails(server: UserHeaderApp) {
  await server.root.outboxDrainer.drainOnce({ limit: 50 });
  return server.emailSender.delivered
    .filter(({ payload }) => payload.kind === 'billing.courtesy-ending')
    .map(({ payload, request }) => ({
      to: payload.to,
      subject: request.subject,
      // Intl writes "R$ 99" with a no-break space.
      text: request.text.replaceAll('\u00a0', ' '),
    }));
}
