import {
  bill,
  billingProfile,
  charge,
  church,
  outboxMessage,
  serviceInvoice,
} from '@church/db';
import { fromDate, fromDateColumn, now, toDate } from '@lunalabs/time';
import { and, asc, eq, gt, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type {
  BillNotice,
  BillNoticeInput,
  BillNoticeRepository,
  BillToTell,
  EnqueueTransactionalEmailInput,
  FindWaitingPaymentConfirmedInput,
  ListBillsToTellInput,
  ListWaitingPaymentsConfirmedInput,
  MarkBillNoticeInput,
  SetPaymentConfirmedWaitInput,
  WaitingPaymentConfirmed,
} from '../../domain/contracts/infrastructure/bill-notice.repository';
import type {
  DrizzleBillNoticeRepositoryInput,
  ReadWaitingPaymentsConfirmedInput,
} from './drizzle-bill-notice.repository.types';
import {
  BILL_INVOICE_FIRST,
  billQualifiesForInvoice,
} from './invoice-conditions';
import { BILLING_TRANSACTIONAL_KIND } from '@/modules/billing/domain/billing-transactional-email';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { currentEmailDeliveryMode } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/**
 * Joins the Bill's payable charge (one at most). A real join, not a subquery
 * in the select list: Drizzle drops the table names of a single-table query,
 * so a correlated `"id"` there would read the charge's own id.
 */
const payableCharge = and(
  eq(charge.billId, bill.id),
  eq(charge.state, 'payable'),
);

export class DrizzleBillNoticeRepository implements BillNoticeRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleBillNoticeRepositoryInput) {
    this.db = db;
  }

  async listBillsToTell({
    limit,
    after,
  }: ListBillsToTellInput): Promise<BillToTell[]> {
    const rows = await getClient({ db: this.db })
      .select({
        billId: bill.id,
        timeZone: church.timezone,
        chargeReference: charge.reference,
        issuedEmailedAt: bill.issuedEmailedAt,
      })
      .from(bill)
      .innerJoin(church, eq(church.id, bill.churchId))
      .leftJoin(charge, payableCharge)
      .where(
        and(
          eq(bill.status, 'unpaid'),
          gt(bill.totalCentavos, 0),
          or(
            isNull(bill.issuedToldAt),
            and(isNull(bill.issuedEmailedAt), isNotNull(charge.reference)),
          ),
          after ? gt(bill.id, after) : undefined,
        ),
      )
      .orderBy(asc(bill.id))
      .limit(limit);
    return rows.map(
      ({ billId, timeZone, chargeReference, issuedEmailedAt }) => ({
        billId,
        timeZone,
        chargeReference,
        emailOwed: chargeReference !== null && issuedEmailedAt === null,
      }),
    );
  }

  async lockBillNotice({
    billId,
    tx,
  }: BillNoticeInput): Promise<BillNotice | null> {
    const client = getClient({ db: this.db, tx });
    // Locked first on its own: a statement that waited for the lock re-reads
    // only the locked row, so a joined charge replaced meanwhile would be stale.
    // list-order: a row lock by primary key
    const [locked] = await client
      .select({ id: bill.id })
      .from(bill)
      .where(eq(bill.id, billId))
      .for('update');
    if (!locked) return null;
    // list-order: one Bill by primary key
    const [row] = await client
      .select({
        billId: bill.id,
        churchId: bill.churchId,
        status: bill.status,
        totalCentavos: bill.totalCentavos,
        month: bill.month,
        dueOn: bill.dueOn,
        issuedAt: bill.issuedAt,
        payerEmail: bill.payerEmail,
        issuedToldAt: bill.issuedToldAt,
        issuedEmailedAt: bill.issuedEmailedAt,
        chargeReference: charge.reference,
        billingEmail: billingProfile.email,
      })
      .from(bill)
      .leftJoin(billingProfile, eq(billingProfile.churchId, bill.churchId))
      .leftJoin(charge, payableCharge)
      .where(eq(bill.id, billId));
    if (!row) return null;
    const { churchId, issuedToldAt, issuedEmailedAt } = row;
    return {
      billId: row.billId,
      churchId: churchId === null ? null : ChurchId.from(churchId),
      status: row.status,
      totalCentavos: row.totalCentavos,
      month: fromDateColumn({ date: row.month }),
      dueOn: fromDateColumn({ date: row.dueOn }),
      issuedAt: fromDate({ date: row.issuedAt }),
      hadPayer: row.payerEmail !== null,
      hasCharge: row.chargeReference !== null,
      chargeReference: row.chargeReference,
      toldAt: issuedToldAt && fromDate({ date: issuedToldAt }),
      emailedAt: issuedEmailedAt && fromDate({ date: issuedEmailedAt }),
      billingEmail: row.billingEmail,
    };
  }

  async markIssuedTold({ billId, at, tx }: MarkBillNoticeInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(bill)
      .set({ issuedToldAt: toDate({ instant: at }) })
      .where(eq(bill.id, billId));
  }

  async markIssuedEmailed({
    billId,
    at,
    tx,
  }: MarkBillNoticeInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(bill)
      .set({ issuedEmailedAt: toDate({ instant: at }) })
      .where(eq(bill.id, billId));
  }

  async clearIssuedEmailed({ billId, tx }: BillNoticeInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(bill)
      .set({ issuedEmailedAt: null })
      .where(eq(bill.id, billId));
  }

  listWaitingPaymentsConfirmed({
    opensOn,
  }: ListWaitingPaymentsConfirmedInput): Promise<WaitingPaymentConfirmed[]> {
    return this.readWaiting({ opensOn });
  }

  async findWaitingPaymentConfirmed({
    billId,
    opensOn,
    tx,
  }: FindWaitingPaymentConfirmedInput): Promise<WaitingPaymentConfirmed | null> {
    const [waiting] = await this.readWaiting({ billId, opensOn, tx });
    return waiting ?? null;
  }

  async setPaymentConfirmedWait({
    billId,
    since,
    tx,
  }: SetPaymentConfirmedWaitInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(bill)
      .set({
        paymentConfirmedWaitsSince: since && toDate({ instant: since }),
      })
      .where(eq(bill.id, billId));
  }

  async enqueueTransactionalEmail({
    churchId,
    payload,
    tx,
  }: EnqueueTransactionalEmailInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .insert(outboxMessage)
      .values({
        churchId,
        kind: BILLING_TRANSACTIONAL_KIND,
        payload,
        correlationId: crypto.randomUUID(),
        scheduledFor: toDate({ instant: now() }),
        emailDeliveryMode: currentEmailDeliveryMode,
      });
  }

  private async readWaiting({
    billId,
    opensOn,
    tx,
  }: ReadWaitingPaymentsConfirmedInput): Promise<WaitingPaymentConfirmed[]> {
    const client = getClient({ db: this.db, tx });
    // list-order: BILL_INVOICE_FIRST ends in the row's id
    const billInvoice = client
      .select({
        state: serviceInvoice.state,
        provider: serviceInvoice.provider,
        providerInvoiceId: serviceInvoice.providerInvoiceId,
        cancelRequestedAt: serviceInvoice.cancelRequestedAt,
        cancelDeniedAt: serviceInvoice.cancelDeniedAt,
      })
      .from(serviceInvoice)
      .where(eq(serviceInvoice.billId, bill.id))
      .orderBy(BILL_INVOICE_FIRST)
      .limit(1)
      .as('bill_invoice');
    const rows = await client
      .select({
        billId: bill.id,
        churchId: bill.churchId,
        paidOn: bill.paidOn,
        waitsSince: bill.paymentConfirmedWaitsSince,
        billingEmail: billingProfile.email,
        willBeIssued: opensOn
          ? billQualifiesForInvoice({ opensOn })
          : sql<boolean>`false`,
        state: billInvoice.state,
        provider: billInvoice.provider,
        providerInvoiceId: billInvoice.providerInvoiceId,
        cancelRequestedAt: billInvoice.cancelRequestedAt,
        cancelDeniedAt: billInvoice.cancelDeniedAt,
      })
      .from(bill)
      .leftJoin(billingProfile, eq(billingProfile.churchId, bill.churchId))
      .leftJoinLateral(billInvoice, sql`true`)
      .where(
        and(
          eq(bill.status, 'paid'),
          isNotNull(bill.churchId),
          isNotNull(bill.paymentConfirmedWaitsSince),
          billId ? eq(bill.id, billId) : undefined,
        ),
      )
      .orderBy(asc(bill.paymentConfirmedWaitsSince), asc(bill.id));
    return rows.flatMap((row) => {
      const { churchId, paidOn, waitsSince, state, provider } = row;
      // Never null here: the query asks for both, and a paid Bill has its day.
      if (!churchId || !paidOn || !waitsSince) return [];
      const { cancelRequestedAt, cancelDeniedAt } = row;
      return [
        {
          billId: row.billId,
          churchId: ChurchId.from(churchId),
          paidOn: fromDateColumn({ date: paidOn }),
          waitsSince: fromDate({ date: waitsSince }),
          billingEmail: row.billingEmail,
          willBeIssued: row.willBeIssued,
          invoice:
            state && provider
              ? {
                  state,
                  provider,
                  providerInvoiceId: row.providerInvoiceId,
                  cancelRequestedAt:
                    cancelRequestedAt && fromDate({ date: cancelRequestedAt }),
                  cancelDeniedAt:
                    cancelDeniedAt && fromDate({ date: cancelDeniedAt }),
                }
              : null,
        },
      ];
    });
  }
}
