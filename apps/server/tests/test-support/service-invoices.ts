import { randomUUID } from 'node:crypto';
import { serviceInvoice } from '@church/db';
import { type Instant, toDate } from '@lunalabs/time';
import { testDb } from '@/tests/integration/repositories/setup';

type ServiceInvoiceRow = typeof serviceInvoice.$inferInsert;

export interface InsertServiceInvoiceInput
  extends Pick<
    ServiceInvoiceRow,
    | 'billId'
    | 'state'
    | 'provider'
    | 'providerInvoiceId'
    | 'cancelRequestedAt'
    | 'cancelDeniedAt'
  > {
  createdAt: Instant;
}

/**
 * One try at a Bill's invoice, written straight to the table: the jobs that
 * move a row from state to state are #1955's.
 */
export async function insertServiceInvoice({
  createdAt,
  provider,
  providerInvoiceId = randomUUID(),
  ...row
}: InsertServiceInvoiceInput): Promise<void> {
  const at = toDate({ instant: createdAt });
  const wasSent = row.state !== 'waiting';
  await testDb.insert(serviceInvoice).values({
    ...row,
    provider,
    origin: 'job',
    createdAt: at,
    ...(wasSent && { sentAt: at, providerInvoiceId }),
  });
}
