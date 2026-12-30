import {
  bill,
  billedMonth,
  billLine,
  charge,
  church,
  organization,
} from '@church/db';
import { fromDate, fromDateColumn, toDate, toDateColumn } from '@lunalabs/time';
import { and, asc, desc, eq, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import type {
  AttachPayerInput,
  BillRepository,
  ChurchBillSummary,
  FindBilledMonthInput,
  FindChurchBillOfMonthInput,
  FindChurchBillStatusInput,
  ListChurchBillsInput,
  ListChurchesToBillInput,
  ListUnpaidChurchBillsInput,
  SaveBilledMonthInput,
} from '../../domain/contracts/infrastructure/bill.repository';
import type { StoredBillStatus } from '../../domain/services/bill/bill-standing.types';
import type { BilledThisMonth } from '../../domain/services/bill/next-bill.types';
import type {
  BillPayerColumns,
  DrizzleBillRepositoryInput,
  PayerColumnsOfInput,
  ReadChurchBillsInput,
} from './drizzle-bill.repository.types';
import { PAYING_CHARGE_FIRST, WAS_PAID } from './paid-charge-conditions';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** The Billing Profile as the Bill's payer snapshot columns. */
function payerColumnsOf({ payer }: PayerColumnsOfInput): BillPayerColumns {
  const { address } = payer;
  return {
    payerLegalName: payer.legalName,
    payerDocumentType: payer.documentType,
    payerDocument: payer.document,
    payerEmail: payer.email,
    payerStreet: address.street,
    payerNumber: address.number,
    payerComplement: address.complement,
    payerBairro: address.bairro,
    payerCity: address.city,
    payerUf: address.uf,
    payerCep: address.cep,
  };
}

export class DrizzleBillRepository implements BillRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleBillRepositoryInput) {
    this.db = db;
  }

  async findBilledMonth({
    churchId,
    month,
    tx,
  }: FindBilledMonthInput): Promise<BilledThisMonth | null> {
    const client = getClient({ db: this.db, tx });
    // list-order: one Billed month per Church and month (primary key)
    const [row] = await client
      .select({ billId: billedMonth.billId })
      .from(billedMonth)
      .where(
        and(
          eq(billedMonth.churchId, churchId),
          eq(billedMonth.month, toDateColumn({ day: month })),
        ),
      );
    if (!row) return null;
    const { billId } = row;
    if (billId === null) return { lines: [] };
    const lines = await client
      .select({
        module: billLine.module,
        firstDay: billLine.firstDay,
        lastDay: billLine.lastDay,
      })
      .from(billLine)
      .where(eq(billLine.billId, billId))
      .orderBy(asc(billLine.firstDay), asc(billLine.id));
    return {
      lines: lines.map(({ module, firstDay, lastDay }) => ({
        module,
        firstDay: fromDateColumn({ date: firstDay }),
        lastDay: fromDateColumn({ date: lastDay }),
      })),
    };
  }

  async saveBilledMonth({
    churchId,
    month,
    bill: issued,
    settledAt,
    tx,
  }: SaveBilledMonthInput): Promise<void> {
    const client = getClient({ db: this.db, tx });
    let billId: string | null = null;
    if (issued) {
      const { memberRange, payer } = issued;
      const [saved] = await client
        .insert(bill)
        .values({
          churchId,
          month: toDateColumn({ day: month }),
          issuedAt: toDate({ instant: issued.issuedAt }),
          dueOn: toDateColumn({ day: issued.dueOn }),
          memberCount: issued.memberCount,
          memberRange: memberRange.position,
          memberRangeFrom: memberRange.from,
          memberRangeUpTo: memberRange.upTo,
          totalCentavos: issued.totalCentavos,
          churchName: issued.churchName,
          ...(payer && payerColumnsOf({ payer })),
          status: issued.status,
          forgivenReason: issued.forgivenReason ?? null,
        })
        .returning({ id: bill.id });
      if (!saved) throw new Error('The Bill was not saved.');
      const { id } = saved;
      billId = id;
      if (issued.lines.length > 0) {
        await client.insert(billLine).values(
          issued.lines.map((line) => ({
            billId: id,
            module: line.module,
            kind: line.kind,
            firstDay: toDateColumn({ day: line.firstDay }),
            lastDay: toDateColumn({ day: line.lastDay }),
            days: line.days,
            unitPriceReais: line.unitPriceReais,
            amountCentavos: line.amountCentavos,
          })),
        );
      }
    }
    await client.insert(billedMonth).values({
      churchId,
      month: toDateColumn({ day: month }),
      billId,
      settledAt: toDate({ instant: settledAt }),
    });
  }

  async listChurchesToBill({
    at,
    limit,
    after,
  }: ListChurchesToBillInput): Promise<ChurchId[]> {
    const when = toDate({ instant: at });
    // The month `at` falls in, in each Church's own time zone: its 1st, and
    // the instant it started.
    const localMonth = sql`date_trunc('month', ${when}::timestamptz at time zone ${church.timezone})`;
    const monthStart = sql`(${localMonth}) at time zone ${church.timezone}`;
    const rows = await this.db
      .select({ id: church.id })
      .from(church)
      .innerJoin(organization, eq(organization.id, church.id))
      .leftJoin(
        billedMonth,
        and(
          eq(billedMonth.churchId, church.id),
          sql`${billedMonth.month} = (${localMonth})::date`,
        ),
      )
      .where(
        and(
          after ? gt(church.id, after) : undefined,
          isNull(billedMonth.churchId),
          sql`${organization.createdAt} < ${monthStart}`,
        ),
      )
      .orderBy(asc(church.id))
      .limit(limit);
    return rows.map(({ id }) => ChurchId.from(id));
  }

  async attachPayer({
    churchId,
    payer,
    at,
    tx,
  }: AttachPayerInput): Promise<number> {
    const attached = await getClient({ db: this.db, tx })
      .update(bill)
      .set({
        ...payerColumnsOf({ payer }),
        payerAttachedAt: toDate({ instant: at }),
      })
      .where(
        and(
          eq(bill.churchId, churchId),
          eq(bill.status, 'unpaid'),
          isNull(bill.payerLegalName),
        ),
      )
      .returning({ id: bill.id });
    return attached.length;
  }

  async findChurchBillOfMonth({
    churchId,
    month,
  }: FindChurchBillOfMonthInput): Promise<ChurchBillSummary | null> {
    const [found] = await this.readChurchBills({
      where: and(
        eq(bill.churchId, churchId),
        eq(bill.month, toDateColumn({ day: month })),
      ),
      limit: 1,
    });
    return found ?? null;
  }

  async findChurchBillStatus({
    churchId,
    billId,
  }: FindChurchBillStatusInput): Promise<StoredBillStatus | null> {
    // list-order: one Bill by its primary key
    const [found] = await this.db
      .select({ status: bill.status })
      .from(bill)
      .where(and(eq(bill.id, billId), eq(bill.churchId, churchId)));
    return found?.status ?? null;
  }

  async listChurchBills({
    churchId,
    before,
    limit,
    tx,
  }: ListChurchBillsInput): Promise<ChurchBillSummary[]> {
    return this.readChurchBills({
      tx,
      where: and(
        eq(bill.churchId, churchId),
        lt(bill.month, toDateColumn({ day: before })),
      ),
      limit,
    });
  }

  async listUnpaidChurchBills({
    churchId,
  }: ListUnpaidChurchBillsInput): Promise<ChurchBillSummary[]> {
    return this.readChurchBills({
      where: and(eq(bill.churchId, churchId), eq(bill.status, 'unpaid')),
    });
  }

  /** Bills latest month first (unique per Church), with their lines. */
  private async readChurchBills({
    where,
    limit,
    tx,
  }: ReadChurchBillsInput): Promise<ChurchBillSummary[]> {
    const client = getClient({ db: this.db, tx });
    // The overdue rule's start reads the Bill's first charge (#1552).
    const firstCharge = client
      .select({ createdAt: sql`min(${charge.createdAt})` })
      .from(charge)
      .where(eq(charge.billId, bill.id));
    // list-order: PAYING_CHARGE_FIRST ends in the id
    const paidThrough = client
      .select({ provider: charge.provider })
      .from(charge)
      .where(and(eq(charge.billId, bill.id), WAS_PAID))
      .orderBy(...PAYING_CHARGE_FIRST)
      .limit(1);
    const query = client
      .select({
        id: bill.id,
        month: bill.month,
        issuedAt: bill.issuedAt,
        dueOn: bill.dueOn,
        totalCentavos: bill.totalCentavos,
        status: bill.status,
        paidOn: bill.paidOn,
        paidWith: bill.paidWith,
        forgivenReason: bill.forgivenReason,
        payerLegalName: bill.payerLegalName,
        payableChargeId: charge.id,
        payerAttachedAt: bill.payerAttachedAt,
        firstChargeAt: sql`(${firstCharge})`.mapWith(charge.createdAt),
        backToUnpaidAt: bill.backToUnpaidAt,
        paidThrough: sql`(${paidThrough})`.mapWith(charge.provider),
      })
      .from(bill)
      // At most one payable charge per Bill (partial unique index): no row repeats.
      .leftJoin(
        charge,
        and(eq(charge.billId, bill.id), eq(charge.state, 'payable')),
      )
      .where(where)
      .orderBy(desc(bill.month), asc(bill.id));
    const rows = await (limit === undefined ? query : query.limit(limit));
    if (rows.length === 0) return [];
    const lines = await client
      .select({
        billId: billLine.billId,
        module: billLine.module,
        kind: billLine.kind,
        firstDay: billLine.firstDay,
        lastDay: billLine.lastDay,
        days: billLine.days,
        unitPriceReais: billLine.unitPriceReais,
        amountCentavos: billLine.amountCentavos,
      })
      .from(billLine)
      .where(
        inArray(
          billLine.billId,
          rows.map(({ id }) => id),
        ),
      )
      .orderBy(asc(billLine.firstDay), asc(billLine.module), asc(billLine.id));
    return rows.map((row) => ({
      id: row.id,
      month: fromDateColumn({ date: row.month }),
      issuedAt: fromDate({ date: row.issuedAt }),
      dueOn: fromDateColumn({ date: row.dueOn }),
      totalCentavos: row.totalCentavos,
      status: row.status,
      paidOn: row.paidOn && fromDateColumn({ date: row.paidOn }),
      paidWith: row.paidWith,
      forgivenReason: row.forgivenReason,
      hasPayer: row.payerLegalName !== null,
      hasPayableCharge: row.payableChargeId !== null,
      paidThrough: row.paidThrough,
      payerAttachedAt:
        row.payerAttachedAt && fromDate({ date: row.payerAttachedAt }),
      firstChargeAt: row.firstChargeAt && fromDate({ date: row.firstChargeAt }),
      backToUnpaidAt:
        row.backToUnpaidAt && fromDate({ date: row.backToUnpaidAt }),
      lines: lines
        .filter(({ billId }) => billId === row.id)
        .map((line) => ({
          module: line.module,
          kind: line.kind,
          firstDay: fromDateColumn({ date: line.firstDay }),
          lastDay: fromDateColumn({ date: line.lastDay }),
          days: line.days,
          unitPriceReais: line.unitPriceReais,
          amountCentavos: line.amountCentavos,
        })),
    }));
  }
}
