import { getDevelopmentDatabaseUrl } from '@church/db/development-database-url';
import { now, today } from '@lunalabs/time';
import pg from 'pg';

const COMMAND = 'billing:simulate-payment';
const TIME_ZONE = 'America/Sao_Paulo';

/**
 * `bun run billing:simulate-payment <church slug> [yyyy-MM]`: the payer paid
 * that month's Bill (this month's when omitted), in this worktree's
 * development database. It is `operator simulate-payment --event confirm`,
 * which refuses a developer's machine; the running server applies it within
 * a minute.
 */
async function simulateDevelopmentPayment(): Promise<void> {
  const [
    church,
    month = today({ instant: now(), timeZone: TIME_ZONE }).slice(0, 7),
  ] = process.argv.slice(2).filter((argument) => argument !== '--');
  if (!church)
    throw new Error(`Usage: bun run ${COMMAND} <church slug> [yyyy-MM]`);
  // Prints the redacted preflight line once the target is accepted.
  const databaseUrl = getDevelopmentDatabaseUrl();
  // Loaded only now: `@church/db`'s entry validates the server environment.
  const schema = await import('@church/db');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const { buildFakePaymentProvider } = await import(
    '@/main/di/billing-provider'
  );
  const { PaymentHintRecorder } = await import(
    '@/modules/billing/application/payment-hint-recorder'
  );
  const { DrizzlePaymentHintRepository } = await import(
    '@/modules/billing/infrastructure/repositories/drizzle-payment-hint.repository'
  );
  const { simulatePayment } = await import('@/scripts/simulate-payment');
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  try {
    const db = drizzle(pool, { schema });
    const fake = buildFakePaymentProvider({ database: db });
    const recorder = new PaymentHintRecorder({
      paymentProvider: fake,
      paymentHintRepository: new DrizzlePaymentHintRepository({ db }),
    });
    await simulatePayment({
      db,
      fake,
      recorder,
      church,
      month,
      event: 'confirm',
    });
    console.log(
      `${COMMAND}: ${church} paid ${month}. The running server shows it within a minute.`,
    );
  } finally {
    await pool.end();
  }
}

if (import.meta.main) {
  simulateDevelopmentPayment().catch((error: unknown) => {
    console.error(`${COMMAND} failed:`, error);
    process.exitCode = 1;
  });
}
