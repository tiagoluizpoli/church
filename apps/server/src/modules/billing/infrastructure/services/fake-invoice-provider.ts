import { fakeProviderInvoice } from '@church/db';
import { fromDateColumn, now, toDate, toDateColumn } from '@lunalabs/time';
import { and, asc, eq, gte, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { FakeInvoiceProvider } from '../../domain/contracts/infrastructure/fake-invoice-provider';
import type {
  IssueInvoiceInput,
  ListInvoicesInput,
  ProviderInvoice,
  ProviderInvoiceInput,
  ProviderInvoiceState,
  ReadProviderInvoice,
} from '../../domain/contracts/infrastructure/invoice-provider';
import { InvoiceProviderError } from '../../domain/errors/invoice-provider-error';
import type {
  DbFakeInvoiceProviderInput,
  FakeInvoiceRow,
  FakeInvoiceRowInput,
  FakeInvoiceTransitionInput,
} from './fake-invoice-provider.types';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const UUID = z.uuid();

/** Valid for the city, so the PDF exists: also with a cancellation asked or denied. */
const VALID_STATES: ProviderInvoiceState[] = [
  'authorised',
  'cancelling',
  'cancel-denied',
];

function invoiceOf({ row }: FakeInvoiceRowInput): ProviderInvoice {
  const { id, customerReference, reference, amountCents, issuedOn, state } =
    row;
  return {
    invoiceId: id,
    customerId: customerReference,
    reference,
    amountCentavos: amountCents,
    issuedOn: fromDateColumn({ date: issuedOn }),
    state,
  };
}

/**
 * The fake invoice provider (spec #1553, section 1), for local runs, tests and
 * the `modules` environment. It issues when asked, twice for one reference
 * too, and waits to be told what the city hall answered.
 */
export class DbFakeInvoiceProvider implements FakeInvoiceProvider {
  readonly provider = 'fake' as const;
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DbFakeInvoiceProviderInput) {
    this.db = db;
  }

  async issue({
    reference,
    customer,
    amountCentavos,
    issueOn,
  }: IssueInvoiceInput): Promise<ProviderInvoice> {
    if (amountCentavos <= 0) {
      throw new InvoiceProviderError({
        refusal: 'invalid-request',
        message: `Invoice ${reference} has no amount.`,
      });
    }
    const [row] = await this.db
      .insert(fakeProviderInvoice)
      .values({
        reference,
        customerReference: customer.reference,
        amountCents: amountCentavos,
        issuedOn: toDateColumn({ day: issueOn }),
        state: 'issuing',
        createdAt: toDate({ instant: now() }),
      })
      .returning();
    if (!row) throw new Error(`Fake invoice ${reference} was not written.`);
    return invoiceOf({ row });
  }

  async read({
    invoiceId,
  }: ProviderInvoiceInput): Promise<ReadProviderInvoice | null> {
    const row = await this.findRow({ invoiceId });
    if (!row) return null;
    const pdfUrl = VALID_STATES.includes(row.state)
      ? `https://fake-invoices.invalid/${row.id}.pdf`
      : null;
    return { ...invoiceOf({ row }), pdfUrl };
  }

  async list(input: ListInvoicesInput): Promise<ProviderInvoice[]> {
    const matches =
      input.by === 'reference'
        ? eq(fakeProviderInvoice.reference, input.reference)
        : gte(
            fakeProviderInvoice.issuedOn,
            toDateColumn({ day: input.issuedSince }),
          );
    const rows = await this.db
      .select()
      .from(fakeProviderInvoice)
      .where(matches)
      .orderBy(asc(fakeProviderInvoice.createdAt), asc(fakeProviderInvoice.id));
    return rows.map((row) => invoiceOf({ row }));
  }

  cancel({ invoiceId }: ProviderInvoiceInput): Promise<ProviderInvoice> {
    return this.transition({
      invoiceId,
      from: ['authorised'],
      to: 'cancelling',
      call: 'cancel',
    });
  }

  authorise({ invoiceId }: ProviderInvoiceInput): Promise<ProviderInvoice> {
    return this.transition({
      invoiceId,
      from: ['issuing'],
      to: 'authorised',
      call: 'authorise',
    });
  }

  refuse({ invoiceId }: ProviderInvoiceInput): Promise<ProviderInvoice> {
    return this.transition({
      invoiceId,
      from: ['issuing'],
      to: 'refused',
      call: 'refuse',
    });
  }

  finishCancellation({
    invoiceId,
  }: ProviderInvoiceInput): Promise<ProviderInvoice> {
    return this.transition({
      invoiceId,
      from: ['authorised', 'cancelling', 'cancel-denied'],
      to: 'cancelled',
      call: 'finishCancellation',
    });
  }

  denyCancellation({
    invoiceId,
  }: ProviderInvoiceInput): Promise<ProviderInvoice> {
    return this.transition({
      invoiceId,
      from: ['authorised', 'cancelling'],
      to: 'cancel-denied',
      call: 'denyCancellation',
    });
  }

  private async findRow({
    invoiceId,
  }: ProviderInvoiceInput): Promise<FakeInvoiceRow | undefined> {
    if (!UUID.safeParse(invoiceId).success) return undefined;
    // list-order: a lookup by primary key
    const [row] = await this.db
      .select()
      .from(fakeProviderInvoice)
      .where(eq(fakeProviderInvoice.id, invoiceId));
    return row;
  }

  /** Changes the state, or refuses an invoice that isn't in one of `from`. */
  private async transition({
    invoiceId,
    from,
    to,
    call,
  }: FakeInvoiceTransitionInput): Promise<ProviderInvoice> {
    const found = await this.findRow({ invoiceId });
    if (!found) {
      throw new InvoiceProviderError({
        refusal: 'unknown-invoice',
        message: `Unknown invoice ${invoiceId}.`,
      });
    }
    const [row] = await this.db
      .update(fakeProviderInvoice)
      .set({ state: to })
      .where(
        and(
          eq(fakeProviderInvoice.id, invoiceId),
          inArray(fakeProviderInvoice.state, from),
        ),
      )
      .returning();
    if (row) return invoiceOf({ row });
    throw new InvoiceProviderError({
      refusal: 'wrong-state',
      message: `Invoice ${invoiceId} is ${found.state}: no ${call}.`,
    });
  }
}
