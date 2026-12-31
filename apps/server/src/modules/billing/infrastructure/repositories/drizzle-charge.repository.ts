import {
  bill,
  charge,
  church,
  paymentHistory,
  providerCustomer,
} from '@church/db';
import { fromDateColumn, toDate, toDateColumn } from '@lunalabs/time';
import {
  and,
  asc,
  eq,
  exists,
  gt,
  gte,
  isNotNull,
  lte,
  notExists,
  type SQL,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import type {
  AddHistoryInput,
  ChargeableBill,
  ChargeRepository,
  ChurchBill,
  FindChargeableBillInput,
  FindChargeInput,
  FindChurchBillInput,
  FindCustomerInput,
  FindPaidChargeInput,
  FindPayableChargeInput,
  ListCancelledChargesInput,
  ListChargeableBillsInput,
  ListHistoryInput,
  ListPayableChargesInput,
  LockBillInput,
  LockedBill,
  MarkBillPaidInput,
  ReopenBillInput,
  SaveChargeInput,
  SaveCustomerInput,
  SaveCustomerOutcome,
  SetChargeStateInput,
  StoredCharge,
  WaiveBillInput,
} from '../../domain/contracts/infrastructure/charge.repository';
import type { ProviderCustomerReference } from '../../domain/contracts/infrastructure/payment-provider';
import type { RecordedPayment } from '../../domain/services/payment/charge-payment.types';
import type {
  ChargeableBillRow,
  ChargeableBillRowInput,
  ChargeableWhereInput,
  ChargeRowInput,
  DrizzleChargeRepositoryInput,
} from './drizzle-charge.repository.types';
import { PAYING_CHARGE_FIRST, WAS_PAID } from './paid-charge-conditions';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import {
  isConstraintViolation,
  PG_FOREIGN_KEY_VIOLATION,
} from '@/modules/core/infrastructure/repositories/unique-violation';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const UUID = z.uuid();

/** The customer row's link to its Church: refused once the Church is gone. */
const CUSTOMER_CHURCH_LINK = 'provider_customer_church_id_church_id_fk';

const CHARGE_COLUMNS = {
  id: charge.id,
  billId: charge.billId,
  provider: charge.provider,
  reference: charge.reference,
  kind: charge.kind,
  authorizationId: charge.authorizationId,
  state: charge.state,
};

const CHARGEABLE_COLUMNS = {
  billId: bill.id,
  churchId: bill.churchId,
  totalCentavos: bill.totalCentavos,
  dueOn: bill.dueOn,
  timeZone: church.timezone,
  payerName: bill.payerLegalName,
  payerDocument: bill.payerDocument,
};

function storedChargeOf({ row }: ChargeRowInput): StoredCharge {
  return { ...row };
}

function chargeableOf({ row }: ChargeableBillRowInput): ChargeableBill {
  const { billId, churchId, totalCentavos, dueOn, timeZone } = row;
  const { payerName, payerDocument } = row;
  if (churchId === null || payerName === null || payerDocument === null) {
    throw new Error(
      `Bill ${billId} was read as chargeable without its Church or payer.`,
    );
  }
  return {
    billId,
    churchId: ChurchId.from(churchId),
    totalCentavos,
    dueOn: fromDateColumn({ date: dueOn }),
    timeZone,
    payer: { name: payerName, document: payerDocument },
  };
}

/**
 * Unpaid, of a Church, with a payer and at least the minimum, and no payable
 * charge: a Bill with no Church is never charged (Q24).
 */
function chargeableWhere({
  db,
  minimumChargeCents,
}: ChargeableWhereInput): SQL | undefined {
  return and(
    eq(bill.status, 'unpaid'),
    isNotNull(bill.churchId),
    isNotNull(bill.payerLegalName),
    gte(bill.totalCentavos, minimumChargeCents),
    notExists(
      db
        .select({ id: charge.id })
        .from(charge)
        .where(and(eq(charge.billId, bill.id), eq(charge.state, 'payable'))),
    ),
  );
}

export class DrizzleChargeRepository implements ChargeRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleChargeRepositoryInput) {
    this.db = db;
  }

  async listChargeableBills({
    minimumChargeCents,
    limit,
    after,
  }: ListChargeableBillsInput): Promise<ChargeableBill[]> {
    const rows: ChargeableBillRow[] = await this.db
      .select(CHARGEABLE_COLUMNS)
      .from(bill)
      .innerJoin(church, eq(church.id, bill.churchId))
      .where(
        and(
          chargeableWhere({ db: this.db, minimumChargeCents }),
          after ? gt(bill.id, after) : undefined,
        ),
      )
      .orderBy(asc(bill.id))
      .limit(limit);
    return rows.map((row) => chargeableOf({ row }));
  }

  async findChargeableBill({
    billId,
    minimumChargeCents,
  }: FindChargeableBillInput): Promise<ChargeableBill | null> {
    // list-order: a lookup by primary key
    const [row] = await this.db
      .select(CHARGEABLE_COLUMNS)
      .from(bill)
      .innerJoin(church, eq(church.id, bill.churchId))
      .where(
        and(
          eq(bill.id, billId),
          chargeableWhere({ db: this.db, minimumChargeCents }),
        ),
      );
    return row ? chargeableOf({ row }) : null;
  }

  async findCustomer({
    churchId,
    provider,
    tx,
  }: FindCustomerInput): Promise<ProviderCustomerReference | null> {
    // list-order: one customer per Church and provider (primary key)
    const [row] = await getClient({ db: this.db, tx })
      .select({ reference: providerCustomer.reference })
      .from(providerCustomer)
      .where(
        and(
          eq(providerCustomer.churchId, churchId),
          eq(providerCustomer.provider, provider),
        ),
      );
    return row?.reference ?? null;
  }

  async saveCustomer({
    churchId,
    provider,
    customer,
    noticesCheckedAt,
  }: SaveCustomerInput): Promise<SaveCustomerOutcome> {
    const checkedAt = toDate({ instant: noticesCheckedAt });
    try {
      await this.db
        .insert(providerCustomer)
        .values({
          churchId,
          provider,
          reference: customer,
          noticesCheckedAt: checkedAt,
        })
        .onConflictDoUpdate({
          target: [providerCustomer.churchId, providerCustomer.provider],
          set: { reference: customer, noticesCheckedAt: checkedAt },
        });
      return 'saved';
    } catch (error) {
      const isChurchGone = isConstraintViolation({
        error,
        code: PG_FOREIGN_KEY_VIOLATION,
        constraint: CUSTOMER_CHURCH_LINK,
      });
      if (isChurchGone) return 'church-gone';
      throw error;
    }
  }

  async findBillChurch({
    billId,
    tx,
  }: LockBillInput): Promise<ChurchId | null> {
    if (!UUID.safeParse(billId).success) return null;
    // list-order: one Bill by primary key, no lock
    const [row] = await getClient({ db: this.db, tx })
      .select({ churchId: bill.churchId })
      .from(bill)
      .where(eq(bill.id, billId));
    return row?.churchId ? ChurchId.from(row.churchId) : null;
  }

  async lockBill({ billId, tx }: LockBillInput): Promise<LockedBill | null> {
    if (!UUID.safeParse(billId).success) return null;
    // list-order: a row lock by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select({
        billId: bill.id,
        churchId: bill.churchId,
        status: bill.status,
        totalCentavos: bill.totalCentavos,
        month: bill.month,
      })
      .from(bill)
      .where(eq(bill.id, billId))
      .for('update');
    if (!row) return null;
    const { churchId, month } = row;
    return {
      ...row,
      churchId: churchId === null ? null : ChurchId.from(churchId),
      month: fromDateColumn({ date: month }),
    };
  }

  async saveCharge({
    billId,
    provider,
    reference,
    state,
    createdAt,
    readAt,
    kind = 'ordinary',
    authorizationId,
    tx,
  }: SaveChargeInput): Promise<StoredCharge> {
    const client = getClient({ db: this.db, tx });
    await client
      .insert(charge)
      .values({
        billId,
        provider,
        reference,
        kind,
        authorizationId: authorizationId ?? null,
        state,
        createdAt: toDate({ instant: createdAt }),
        stateReadAt: toDate({ instant: readAt }),
      })
      .onConflictDoNothing({ target: [charge.provider, charge.reference] });
    const saved = await this.findCharge({ provider, reference, tx });
    if (!saved) throw new Error(`Charge ${reference} was not saved.`);
    return saved;
  }

  async findCharge({
    provider,
    reference,
    tx,
  }: FindChargeInput): Promise<StoredCharge | null> {
    // list-order: one charge per provider and reference (unique key)
    const [row] = await getClient({ db: this.db, tx })
      .select(CHARGE_COLUMNS)
      .from(charge)
      .where(
        and(eq(charge.provider, provider), eq(charge.reference, reference)),
      );
    return row ? storedChargeOf({ row }) : null;
  }

  async findPayableCharge({
    billId,
    tx,
  }: FindPayableChargeInput): Promise<StoredCharge | null> {
    // list-order: one payable charge per Bill (the partial unique index)
    const [row] = await getClient({ db: this.db, tx })
      .select(CHARGE_COLUMNS)
      .from(charge)
      .where(and(eq(charge.billId, billId), eq(charge.state, 'payable')));
    return row ? storedChargeOf({ row }) : null;
  }

  async findPaidCharge({
    billId,
  }: FindPaidChargeInput): Promise<StoredCharge | null> {
    // list-order: PAYING_CHARGE_FIRST ends in the id
    const [row] = await this.db
      .select(CHARGE_COLUMNS)
      .from(charge)
      .where(and(eq(charge.billId, billId), WAS_PAID))
      .orderBy(...PAYING_CHARGE_FIRST)
      .limit(1);
    return row ? storedChargeOf({ row }) : null;
  }

  async setChargeState({
    chargeId,
    state,
    at,
    readAt,
    tx,
  }: SetChargeStateInput): Promise<boolean> {
    const learntAt = toDate({ instant: at });
    const stateReadAt = toDate({ instant: readAt });
    // Read again cancelled, it keeps when we first learnt it was; one
    // adopted already cancelled was stored with none.
    const cancelledAt =
      state === 'cancelled'
        ? sql`coalesce(${charge.cancelledAt}, ${learntAt}::timestamptz)`
        : null;
    const written = await getClient({ db: this.db, tx })
      .update(charge)
      .set({ state, cancelledAt, stateReadAt })
      .where(and(eq(charge.id, chargeId), lte(charge.stateReadAt, stateReadAt)))
      .returning({ id: charge.id });
    return written.length > 0;
  }

  async listHistory({
    billId,
    tx,
  }: ListHistoryInput): Promise<RecordedPayment[]> {
    return await getClient({ db: this.db, tx })
      .select({
        chargeId: paymentHistory.chargeId,
        kind: paymentHistory.kind,
        amountCentavos: paymentHistory.amountCentavos,
      })
      .from(paymentHistory)
      .where(eq(paymentHistory.billId, billId))
      .orderBy(
        // One apply can learn a payment and its refund at once: the day
        // each happened keeps them in order.
        asc(paymentHistory.learntAt),
        asc(paymentHistory.happenedOn),
        asc(paymentHistory.id),
      );
  }

  async addHistory({
    billId,
    chargeId,
    payments,
    learntAt,
    tx,
  }: AddHistoryInput): Promise<void> {
    if (payments.length === 0) return;
    const learnt = toDate({ instant: learntAt });
    await getClient({ db: this.db, tx })
      .insert(paymentHistory)
      .values(
        payments.map(({ kind, amountCentavos, happenedOn }) => ({
          billId,
          chargeId,
          kind,
          amountCentavos,
          happenedOn: toDateColumn({ day: happenedOn }),
          learntAt: learnt,
        })),
      );
  }

  async markBillPaid({
    billId,
    paidOn,
    paidWith,
    learntAt,
    tx,
  }: MarkBillPaidInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(bill)
      .set({
        status: 'paid',
        paidOn: toDateColumn({ day: paidOn }),
        paidWith,
        paidLearntAt: toDate({ instant: learntAt }),
      })
      .where(eq(bill.id, billId));
  }

  async reopenBill({ billId, at, tx }: ReopenBillInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(bill)
      .set({
        status: 'unpaid',
        backToUnpaidAt: toDate({ instant: at }),
        paymentConfirmedWaitsSince: null,
      })
      .where(eq(bill.id, billId));
  }

  async waiveBill({ billId, chargeId, tx }: WaiveBillInput): Promise<boolean> {
    const client = getClient({ db: this.db, tx });
    const charges = (...conditions: SQL[]) =>
      // list-order: an EXISTS sub-select; no row is read out
      client
        .select({ id: charge.id })
        .from(charge)
        .where(and(eq(charge.billId, bill.id), ...conditions));
    const noPayable = notExists(charges(eq(charge.state, 'payable')));
    // The payment applier cancelled it before this commit; paid or refunded
    // in the gap, it stops the Waiver.
    const cancelled = chargeId
      ? exists(charges(eq(charge.id, chargeId), eq(charge.state, 'cancelled')))
      : undefined;
    const rows = await client
      .update(bill)
      .set({ status: 'forgiven', forgivenReason: 'waived' })
      .where(
        and(
          eq(bill.id, billId),
          eq(bill.status, 'unpaid'),
          noPayable,
          cancelled,
        ),
      )
      .returning({ id: bill.id });
    return rows.length > 0;
  }

  async listPayableCharges({
    provider,
    limit,
    after,
  }: ListPayableChargesInput): Promise<StoredCharge[]> {
    const rows = await this.db
      .select(CHARGE_COLUMNS)
      .from(charge)
      .where(
        and(
          eq(charge.provider, provider),
          eq(charge.state, 'payable'),
          after ? gt(charge.id, after) : undefined,
        ),
      )
      .orderBy(asc(charge.id))
      .limit(limit);
    return rows.map((row) => storedChargeOf({ row }));
  }

  async listCancelledCharges({
    provider,
    since,
    limit,
    after,
  }: ListCancelledChargesInput): Promise<StoredCharge[]> {
    const rows = await this.db
      .select(CHARGE_COLUMNS)
      .from(charge)
      .where(
        and(
          eq(charge.provider, provider),
          eq(charge.state, 'cancelled'),
          gte(charge.cancelledAt, toDate({ instant: since })),
          after ? gt(charge.id, after) : undefined,
        ),
      )
      .orderBy(asc(charge.id))
      .limit(limit);
    return rows.map((row) => storedChargeOf({ row }));
  }

  async findChurchBill({
    churchId,
    billId,
  }: FindChurchBillInput): Promise<ChurchBill | null> {
    if (!UUID.safeParse(billId).success) return null;
    // list-order: a lookup by primary key
    const [row] = await this.db
      .select({
        billId: bill.id,
        status: bill.status,
        totalCentavos: bill.totalCentavos,
        timeZone: church.timezone,
      })
      .from(bill)
      .innerJoin(church, eq(church.id, bill.churchId))
      .where(and(eq(bill.id, billId), eq(bill.churchId, churchId)));
    return row ?? null;
  }
}
