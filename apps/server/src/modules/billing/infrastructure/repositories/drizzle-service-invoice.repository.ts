import { bill, billLine, organization, serviceInvoice } from '@church/db';
import { fromDate, fromDateColumn, type Instant, toDate } from '@lunalabs/time';
import {
  and,
  asc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import type { InvoicePayer } from '../../domain/contracts/infrastructure/invoice-provider';
import type {
  AddJobInvoiceInput,
  AddOperatorInvoiceInput,
  ClaimInvoiceInput,
  FindInvoicesInput,
  InvoiceBill,
  InvoiceBillInput,
  InvoiceOfBill,
  InvoicesOfProviderInput,
  ListBillsToInvoiceInput,
  ListLateInvoicesInput,
  ListLiveInvoicesInput,
  ListOpenInvoicesInput,
  MarkUnpaidReportedInput,
  OperatorInvoiceBill,
  RequestCancellationInput,
  SaveInvoiceStateInput,
  ServiceInvoiceRepository,
  StoredServiceInvoice,
  WaitingInvoiceInput,
} from '../../domain/contracts/infrastructure/service-invoice.repository';
import type {
  BillPayerInput,
  DrizzleServiceInvoiceRepositoryInput,
  OptionalDateInput,
  ServiceInvoiceRowInput,
} from './drizzle-service-invoice.repository.types';
import {
  BILL_INVOICE_FIRST,
  BILL_INVOICE_ID,
  billQualifiesForInvoice,
} from './invoice-conditions';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import {
  getClient,
  isValidUuid,
} from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const NAMED = { id: serviceInvoice.id, billId: serviceInvoice.billId };

function instantOf({ date }: OptionalDateInput): Instant | null {
  return date && fromDate({ date });
}

function storedInvoiceOf({
  row,
}: ServiceInvoiceRowInput): StoredServiceInvoice {
  const { id, billId, provider, origin, state, createdAt } = row;
  const { providerInvoiceId, providerCustomerId } = row;
  return {
    id,
    billId,
    provider,
    origin,
    state,
    providerInvoiceId,
    providerCustomerId,
    createdAt: fromDate({ date: createdAt }),
    triedAt: instantOf({ date: row.triedAt }),
    sentAt: instantOf({ date: row.sentAt }),
    stateReadAt: instantOf({ date: row.stateReadAt }),
    cancelRequestedAt: instantOf({ date: row.cancelRequestedAt }),
    cancelDeniedAt: instantOf({ date: row.cancelDeniedAt }),
  };
}

/** The Bill's payer snapshot, without its email: an invoice never carries it. */
function invoicePayerSnapshotOf({ row }: BillPayerInput): InvoicePayer | null {
  const { payerLegalName, payerDocumentType, payerDocument } = row;
  const { payerStreet, payerNumber, payerComplement } = row;
  const { payerBairro: neighborhood, payerCity, payerUf, payerCep } = row;
  if (
    payerLegalName === null ||
    payerDocumentType === null ||
    payerDocument === null ||
    payerStreet === null ||
    payerNumber === null ||
    neighborhood === null ||
    payerCity === null ||
    payerUf === null ||
    payerCep === null
  ) {
    return null;
  }
  return {
    legalName: payerLegalName,
    documentType: payerDocumentType as InvoicePayer['documentType'],
    document: payerDocument,
    address: {
      street: payerStreet,
      number: payerNumber,
      complement: payerComplement,
      bairro: neighborhood,
      city: payerCity,
      uf: payerUf as InvoicePayer['address']['uf'],
      cep: payerCep,
    },
  };
}

/**
 * A qualifying Bill the job invoices: never tried, or its invoice cancelled and
 * the payment learnt after the last cancellation requested on any of its rows
 * (spec #1553, section 5).
 */
function isBillToInvoice({
  opensOn,
}: ListBillsToInvoiceInput): SQL | undefined {
  return and(
    billQualifiesForInvoice({ opensOn }),
    sql`coalesce((
      select ${serviceInvoice.state} = 'cancelled'
        and ${bill.paidLearntAt} > (
          select max(cancelled.cancel_requested_at)
          from ${serviceInvoice} cancelled
          where cancelled.bill_id = ${bill.id}
            and cancelled.state = 'cancelled'
        )
      from ${serviceInvoice}
      where ${serviceInvoice.billId} = ${bill.id}
      order by ${BILL_INVOICE_FIRST}
      limit 1
    ), not exists (
      select 1 from ${serviceInvoice} tried where tried.bill_id = ${bill.id}
    ))`,
  );
}

export class DrizzleServiceInvoiceRepository
  implements ServiceInvoiceRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleServiceInvoiceRepositoryInput) {
    this.db = db;
  }

  async listBillsToInvoice(input: ListBillsToInvoiceInput): Promise<string[]> {
    const rows = await this.db
      .select({ billId: bill.id })
      .from(bill)
      .where(isBillToInvoice(input))
      .orderBy(asc(bill.paidOn), asc(bill.id));
    return rows.map(({ billId }) => billId);
  }

  async lockBill({ billId, tx }: InvoiceBillInput): Promise<boolean> {
    // list-order: a row lock by primary key
    const locked = await getClient({ db: this.db, tx })
      .select({ id: bill.id })
      .from(bill)
      .where(eq(bill.id, billId))
      .for('update');
    return locked.length > 0;
  }

  async addForJob({
    billId,
    opensOn,
    provider,
    createdAt,
    tx,
  }: AddJobInvoiceInput): Promise<boolean> {
    const client = getClient({ db: this.db, tx });
    // list-order: a lookup by primary key
    const [due] = await client
      .select({ id: bill.id })
      .from(bill)
      .where(and(eq(bill.id, billId), isBillToInvoice({ opensOn })));
    if (!due) return false;
    await client.insert(serviceInvoice).values({
      billId,
      provider,
      state: 'waiting',
      origin: 'job',
      createdAt: toDate({ instant: createdAt }),
    });
    return true;
  }

  async addForOperator({
    billId,
    provider,
    createdAt,
    tx,
  }: AddOperatorInvoiceInput): Promise<string> {
    const [added] = await getClient({ db: this.db, tx })
      .insert(serviceInvoice)
      .values({
        billId,
        provider,
        state: 'waiting',
        origin: 'operator',
        createdAt: toDate({ instant: createdAt }),
      })
      .returning({ id: serviceInvoice.id });
    if (!added) throw new Error(`No invoice row was added for Bill ${billId}.`);
    return added.id;
  }

  async requestCancellation({
    id,
    at,
    tx,
  }: RequestCancellationInput): Promise<void> {
    const requested = await getClient({ db: this.db, tx })
      .update(serviceInvoice)
      .set({ cancelRequestedAt: toDate({ instant: at }) })
      .where(
        and(
          eq(serviceInvoice.id, id),
          eq(serviceInvoice.state, 'authorised'),
          isNull(serviceInvoice.cancelRequestedAt),
          isNull(serviceInvoice.cancelDeniedAt),
        ),
      )
      .returning({ id: serviceInvoice.id });
    // Throws, so no Operator Action says what didn't happen.
    if (requested.length === 0) {
      throw new Error(`Invoice ${id} changed meanwhile. Run it again.`);
    }
  }

  async findBillInvoice({
    billId,
    tx,
  }: InvoiceBillInput): Promise<StoredServiceInvoice | null> {
    // list-order: the Bill's invoice alone; the order ends in the row's id
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(serviceInvoice)
      .where(eq(serviceInvoice.billId, billId))
      .orderBy(BILL_INVOICE_FIRST)
      .limit(1);
    return row ? storedInvoiceOf({ row }) : null;
  }

  async findBillForOperator({
    billId,
    tx,
  }: InvoiceBillInput): Promise<OperatorInvoiceBill | null> {
    // list-order: a lookup by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select({
        billId: bill.id,
        month: bill.month,
        status: bill.status,
        forgivenReason: bill.forgivenReason,
        totalCentavos: bill.totalCentavos,
        // All of the snapshot is there, or none of it (its check).
        hasPayer: sql<boolean>`${bill.payerLegalName} is not null`,
        church: {
          id: organization.id,
          name: organization.name,
          slug: organization.slug,
        },
      })
      .from(bill)
      .leftJoin(organization, eq(organization.id, bill.churchId))
      .where(eq(bill.id, billId));
    return row ? { ...row, month: fromDateColumn({ date: row.month }) } : null;
  }

  async listRefusedBills(): Promise<string[]> {
    const rows = await this.db
      .select({ billId: bill.id })
      .from(bill)
      .innerJoin(serviceInvoice, eq(serviceInvoice.id, BILL_INVOICE_ID))
      .where(
        and(
          eq(serviceInvoice.state, 'refused'),
          eq(bill.status, 'paid'),
          gt(bill.totalCentavos, 0),
        ),
      )
      .orderBy(asc(bill.month), asc(bill.id));
    return rows.map(({ billId }) => billId);
  }

  async listWaiting({
    provider,
  }: InvoicesOfProviderInput): Promise<InvoiceOfBill[]> {
    return await this.db
      .select(NAMED)
      .from(serviceInvoice)
      .where(
        and(
          eq(serviceInvoice.provider, provider),
          eq(serviceInvoice.state, 'waiting'),
        ),
      )
      .orderBy(
        sql`${serviceInvoice.triedAt} asc nulls first`,
        asc(serviceInvoice.createdAt),
        asc(serviceInvoice.id),
      );
  }

  async findBill({
    billId,
    tx,
  }: InvoiceBillInput): Promise<InvoiceBill | null> {
    const client = getClient({ db: this.db, tx });
    // list-order: a lookup by primary key
    const [row] = await client.select().from(bill).where(eq(bill.id, billId));
    if (!row) return null;
    const lines = await client
      .select({ module: billLine.module })
      .from(billLine)
      .where(eq(billLine.billId, billId))
      .orderBy(asc(billLine.module), asc(billLine.id));
    const { churchId, month, status, totalCentavos, paidOn } = row;
    return {
      billId,
      churchId: churchId === null ? null : ChurchId.from(churchId),
      month: fromDateColumn({ date: month }),
      status,
      totalCentavos,
      paidOn: paidOn && fromDateColumn({ date: paidOn }),
      payer: invoicePayerSnapshotOf({ row }),
      modules: lines.map(({ module }) => module),
    };
  }

  async listOfBill({
    billId,
    tx,
  }: InvoiceBillInput): Promise<StoredServiceInvoice[]> {
    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(serviceInvoice)
      .where(eq(serviceInvoice.billId, billId))
      .orderBy(asc(serviceInvoice.createdAt), asc(serviceInvoice.id));
    return rows.map((row) => storedInvoiceOf({ row }));
  }

  async claim({
    id,
    at,
    lastTriedBy,
    tx,
  }: ClaimInvoiceInput): Promise<boolean> {
    const claimed = await getClient({ db: this.db, tx })
      .update(serviceInvoice)
      .set({ triedAt: toDate({ instant: at }) })
      .where(
        and(
          eq(serviceInvoice.id, id),
          eq(serviceInvoice.state, 'waiting'),
          or(
            isNull(serviceInvoice.triedAt),
            lte(serviceInvoice.triedAt, toDate({ instant: lastTriedBy })),
          ),
        ),
      )
      .returning({ id: serviceInvoice.id });
    return claimed.length > 0;
  }

  async removeWaiting({
    id,
    triedAt,
    tx,
  }: WaitingInvoiceInput): Promise<boolean> {
    const removed = await getClient({ db: this.db, tx })
      .delete(serviceInvoice)
      .where(this.isWaitingOfTry({ id, triedAt }))
      .returning({ id: serviceInvoice.id });
    return removed.length > 0;
  }

  async refuseWaiting({
    id,
    triedAt,
    tx,
  }: WaitingInvoiceInput): Promise<boolean> {
    const refused = await getClient({ db: this.db, tx })
      .update(serviceInvoice)
      .set({ state: 'refused' })
      .where(this.isWaitingOfTry({ id, triedAt }))
      .returning({ id: serviceInvoice.id });
    return refused.length > 0;
  }

  async saveState({ id, next, tx }: SaveInvoiceStateInput): Promise<boolean> {
    const { state, providerInvoiceId, providerCustomerId, stateReadAt } = next;
    const { sentAt, cancelRequestedAt, cancelDeniedAt } = next;
    const readAt = stateReadAt && toDate({ instant: stateReadAt });
    const saved = await getClient({ db: this.db, tx })
      .update(serviceInvoice)
      .set({
        state,
        providerInvoiceId,
        providerCustomerId,
        stateReadAt: readAt,
        sentAt: sentAt && toDate({ instant: sentAt }),
        cancelRequestedAt:
          cancelRequestedAt && toDate({ instant: cancelRequestedAt }),
        cancelDeniedAt: cancelDeniedAt && toDate({ instant: cancelDeniedAt }),
        // Read here, not from `next`: the report is noted under no lock.
        unpaidReportedAt: sql`case
          when ${serviceInvoice.providerInvoiceId} <> ${providerInvoiceId} then null
          else ${serviceInvoice.unpaidReportedAt}
        end`,
      })
      .where(
        and(
          eq(serviceInvoice.id, id),
          or(
            isNull(serviceInvoice.stateReadAt),
            readAt ? lte(serviceInvoice.stateReadAt, readAt) : undefined,
          ),
        ),
      )
      .returning({ id: serviceInvoice.id });
    return saved.length > 0;
  }

  async listOpen({
    provider,
    boundary,
    side,
  }: ListOpenInvoicesInput): Promise<StoredServiceInvoice[]> {
    // The later of the two; a null one is ignored.
    const openedAt = sql`greatest(${serviceInvoice.sentAt}, ${serviceInvoice.cancelRequestedAt})`;
    const at = sql.param(toDate({ instant: boundary }), serviceInvoice.sentAt);
    const rows = await this.db
      .select()
      .from(serviceInvoice)
      .where(
        and(
          eq(serviceInvoice.provider, provider),
          or(
            eq(serviceInvoice.state, 'sent'),
            and(
              eq(serviceInvoice.state, 'authorised'),
              isNotNull(serviceInvoice.cancelRequestedAt),
              isNull(serviceInvoice.cancelDeniedAt),
            ),
          ),
          side === 'since' ? gte(openedAt, at) : lt(openedAt, at),
        ),
      )
      .orderBy(asc(serviceInvoice.stateReadAt), asc(serviceInvoice.id));
    return rows.map((row) => storedInvoiceOf({ row }));
  }

  async listValidOnUnpaidBills(): Promise<InvoiceOfBill[]> {
    return await this.db
      .select(NAMED)
      .from(serviceInvoice)
      .innerJoin(bill, eq(bill.id, serviceInvoice.billId))
      .where(
        and(
          eq(serviceInvoice.state, 'authorised'),
          ne(bill.status, 'paid'),
          or(
            isNull(serviceInvoice.unpaidReportedAt),
            lt(serviceInvoice.unpaidReportedAt, bill.backToUnpaidAt),
          ),
        ),
      )
      .orderBy(asc(serviceInvoice.createdAt), asc(serviceInvoice.id));
  }

  async markUnpaidReported({
    ids,
    at,
  }: MarkUnpaidReportedInput): Promise<void> {
    await this.db
      .update(serviceInvoice)
      .set({ unpaidReportedAt: toDate({ instant: at }) })
      .where(inArray(serviceInvoice.id, ids));
  }

  async listLate({
    createdBy,
  }: ListLateInvoicesInput): Promise<InvoiceOfBill[]> {
    return await this.db
      .select(NAMED)
      .from(serviceInvoice)
      .innerJoin(bill, eq(bill.id, serviceInvoice.billId))
      .where(
        and(
          lte(serviceInvoice.createdAt, toDate({ instant: createdBy })),
          or(
            inArray(serviceInvoice.state, ['waiting', 'sent']),
            and(
              eq(serviceInvoice.state, 'refused'),
              eq(bill.status, 'paid'),
              eq(serviceInvoice.id, BILL_INVOICE_ID),
            ),
          ),
        ),
      )
      .orderBy(asc(serviceInvoice.createdAt), asc(serviceInvoice.id));
  }

  async hasAny({ provider }: InvoicesOfProviderInput): Promise<boolean> {
    // list-order: whether one exists, not which
    const found = await this.db
      .select({ id: serviceInvoice.id })
      .from(serviceInvoice)
      .where(eq(serviceInvoice.provider, provider))
      .limit(1);
    return found.length > 0;
  }

  async findMany({
    provider,
    ids,
  }: FindInvoicesInput): Promise<StoredServiceInvoice[]> {
    const rows = await this.db
      .select()
      .from(serviceInvoice)
      .where(
        and(
          eq(serviceInvoice.provider, provider),
          // The ids come from the provider's list: another form names no row.
          inArray(serviceInvoice.id, ids.filter(isValidUuid)),
        ),
      )
      .orderBy(asc(serviceInvoice.createdAt), asc(serviceInvoice.id));
    return rows.map((row) => storedInvoiceOf({ row }));
  }

  async listLiveOfBills({
    billIds,
  }: ListLiveInvoicesInput): Promise<StoredServiceInvoice[]> {
    const rows = await this.db
      .select()
      .from(serviceInvoice)
      .where(
        and(
          inArray(serviceInvoice.billId, billIds),
          inArray(serviceInvoice.state, ['sent', 'authorised']),
        ),
      )
      .orderBy(asc(serviceInvoice.createdAt), asc(serviceInvoice.id));
    return rows.map((row) => storedInvoiceOf({ row }));
  }

  /** Tried again since, or answered, the row is no longer this try's. */
  private isWaitingOfTry({
    id,
    triedAt,
  }: Omit<WaitingInvoiceInput, 'tx'>): SQL | undefined {
    return and(
      eq(serviceInvoice.id, id),
      eq(serviceInvoice.state, 'waiting'),
      triedAt
        ? eq(serviceInvoice.triedAt, toDate({ instant: triedAt }))
        : isNull(serviceInvoice.triedAt),
    );
  }
}
