import { bill, serviceInvoice, type TenancyWriter } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { findChurchMonth } from './church-month';
import type { FakeInvoiceProvider } from '@/modules/billing/domain/contracts/infrastructure/fake-invoice-provider';
import type { ProviderInvoice } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';

/** What the Platform Operator can make the city hall answer. */
export const SIMULATED_INVOICE_EVENTS = [
  'authorise',
  'refuse',
  'cancel',
  'deny-cancel',
] as const;

export interface SimulateInvoiceInput {
  db: TenancyWriter;
  fakeInvoices: FakeInvoiceProvider;
  /** The Church's slug or id. */
  church: string;
  /** `yyyy-MM`: the month of the Bill whose invoice it is. */
  month: string;
  event: string;
}

/**
 * Drives the fake provider's invoice of a Church's month (spec #1553, section
 * 10): the city authorised or refused it, or cancelled it or denied the
 * cancellation, asked for by the app or in the provider's panel. The invoice
 * is the Bill's newest try that was sent. Only the fake changes: our row
 * follows when the app next reads it.
 */
export async function simulateInvoice({
  db,
  fakeInvoices,
  church,
  month,
  event,
}: SimulateInvoiceInput): Promise<ProviderInvoice> {
  const simulated = SIMULATED_INVOICE_EVENTS.find((known) => known === event);
  if (!simulated) {
    throw new Error(
      `The event must be one of ${SIMULATED_INVOICE_EVENTS.join(', ')}, not "${event}".`,
    );
  }
  const { churchId, billMonth } = await findChurchMonth({ db, church, month });
  const [newest] = await db
    .select({ invoiceId: serviceInvoice.providerInvoiceId })
    .from(serviceInvoice)
    .innerJoin(bill, eq(bill.id, serviceInvoice.billId))
    .where(
      and(
        eq(bill.churchId, churchId),
        eq(bill.month, billMonth),
        eq(serviceInvoice.provider, 'fake'),
        isNotNull(serviceInvoice.providerInvoiceId),
      ),
    )
    .orderBy(desc(serviceInvoice.createdAt), desc(serviceInvoice.id))
    .limit(1);
  if (!newest?.invoiceId) {
    throw new NotFoundError(
      `Church "${church}" has no invoice sent for its Bill of ${month}.`,
    );
  }
  const input = { invoiceId: newest.invoiceId };
  switch (simulated) {
    case 'authorise':
      return await fakeInvoices.authorise(input);
    case 'refuse':
      return await fakeInvoices.refuse(input);
    case 'cancel':
      return await fakeInvoices.finishCancellation(input);
    case 'deny-cancel':
      return await fakeInvoices.denyCancellation(input);
  }
}
