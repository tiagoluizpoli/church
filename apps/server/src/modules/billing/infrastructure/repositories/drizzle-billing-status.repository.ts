import {
  bill,
  charge,
  church,
  churchModule,
  memberCount,
  moduleTrial,
  organization,
  paymentHistory,
  serviceInvoice,
} from '@church/db';
import { fromDate, fromDateColumn, toDateColumn } from '@lunalabs/time';
import { and, asc, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import type {
  BillingStatusReadInput,
  BillingStatusRepository,
  ListReportedMemberCountsInput,
  ListReportedModulesInput,
  ReportedChurch,
  ReportedInvoice,
  ReportedMemberCount,
  ReportedModule,
  ReportedPayment,
  ReportedTrial,
  ReportedUnpaidBill,
} from '../../domain/contracts/infrastructure/billing-status.repository';
import {
  courtesyPeriodsColumn,
  courtesyPeriodsFrom,
} from './courtesy-periods.sql';
import type { DrizzleBillingStatusRepositoryInput } from './drizzle-billing-status.repository.types';
import { BILL_INVOICE_ID } from './invoice-conditions';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { churchModuleOf } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleBillingStatusRepository implements BillingStatusRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleBillingStatusRepositoryInput) {
    this.db = db;
  }

  async listChurches({
    tx,
  }: BillingStatusReadInput): Promise<ReportedChurch[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({
        id: church.id,
        name: organization.name,
        slug: organization.slug,
        timeZone: church.timezone,
        periods: courtesyPeriodsColumn(church.id),
      })
      .from(church)
      .innerJoin(organization, eq(organization.id, church.id))
      // list-order: by name, then by id for a tie
      .orderBy(asc(organization.name), asc(church.id));
    return rows.map(({ id, periods, ...row }) => ({
      ...row,
      churchId: ChurchId.from(id),
      courtesyPeriods: courtesyPeriodsFrom(periods),
    }));
  }

  async listModules({
    modules,
    tx,
  }: ListReportedModulesInput): Promise<ReportedModule[]> {
    // list-order: the primary key
    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(churchModule)
      .where(inArray(churchModule.module, [...modules]))
      .orderBy(asc(churchModule.churchId), asc(churchModule.module));
    return rows.map((row) => ({
      churchId: ChurchId.from(row.churchId),
      module: churchModuleOf(row),
    }));
  }

  async listTrials({
    modules,
    tx,
  }: ListReportedModulesInput): Promise<ReportedTrial[]> {
    // list-order: read into a map by Church and Module
    const rows = await getClient({ db: this.db, tx })
      .select({
        churchId: moduleTrial.churchId,
        module: moduleTrial.module,
        lastDay: moduleTrial.lastDay,
      })
      .from(moduleTrial)
      .where(inArray(moduleTrial.module, [...modules]));
    return rows.map((row) => ({
      churchId: ChurchId.from(row.churchId),
      module: row.module,
      lastDay: fromDateColumn({ date: row.lastDay }),
    }));
  }

  async listUnpaidBills({
    tx,
  }: BillingStatusReadInput): Promise<ReportedUnpaidBill[]> {
    const firstCharge = getClient({ db: this.db, tx })
      .select({ createdAt: sql`min(${charge.createdAt})` })
      .from(charge)
      .where(eq(charge.billId, bill.id));
    // list-order: only summed and the largest taken, so order does not matter
    const rows = await getClient({ db: this.db, tx })
      .select({
        churchId: bill.churchId,
        totalCentavos: bill.totalCentavos,
        dueOn: bill.dueOn,
        hasPayer: isNotNull(bill.payerLegalName).mapWith(Boolean),
        payerAttachedAt: bill.payerAttachedAt,
        firstChargeAt: sql`(${firstCharge})`.mapWith(charge.createdAt),
        backToUnpaidAt: bill.backToUnpaidAt,
      })
      .from(bill)
      .where(and(eq(bill.status, 'unpaid'), isNotNull(bill.churchId)));
    return rows.flatMap((row) =>
      row.churchId === null
        ? []
        : [
            {
              churchId: ChurchId.from(row.churchId),
              totalCentavos: row.totalCentavos,
              dueOn: fromDateColumn({ date: row.dueOn }),
              hasPayer: row.hasPayer,
              payerAttachedAt:
                row.payerAttachedAt && fromDate({ date: row.payerAttachedAt }),
              firstChargeAt:
                row.firstChargeAt && fromDate({ date: row.firstChargeAt }),
              backToUnpaidAt:
                row.backToUnpaidAt && fromDate({ date: row.backToUnpaidAt }),
            },
          ],
    );
  }

  async listMemberCounts({
    months,
    tx,
  }: ListReportedMemberCountsInput): Promise<ReportedMemberCount[]> {
    const dates = months.map((day) => toDateColumn({ day }));
    // list-order: one row per Church and month, read into a map
    const rows = await getClient({ db: this.db, tx })
      .select({
        churchId: memberCount.churchId,
        month: memberCount.month,
        highestCount: memberCount.highestCount,
      })
      .from(memberCount)
      .where(inArray(memberCount.month, dates));
    return rows.map((row) => ({
      churchId: ChurchId.from(row.churchId),
      month: fromDateColumn({ date: row.month }),
      highestCount: row.highestCount,
    }));
  }

  async listReviewPayments({
    tx,
  }: BillingStatusReadInput): Promise<ReportedPayment[]> {
    const flagged = getClient({ db: this.db, tx })
      .select({ billId: paymentHistory.billId })
      .from(paymentHistory)
      .where(inArray(paymentHistory.kind, ['paid-twice', 'partial-refund']));
    const rows = await getClient({ db: this.db, tx })
      .select({
        churchId: bill.churchId,
        billId: bill.id,
        month: bill.month,
        status: bill.status,
        forgivenReason: bill.forgivenReason,
        totalCentavos: bill.totalCentavos,
        chargeId: paymentHistory.chargeId,
        kind: paymentHistory.kind,
        amountCentavos: paymentHistory.amountCentavos,
        happenedOn: paymentHistory.happenedOn,
      })
      .from(paymentHistory)
      .innerJoin(bill, eq(bill.id, paymentHistory.billId))
      // A deleted Church's Bills too: money to refund outlives the Church.
      .where(or(eq(bill.status, 'forgiven'), inArray(bill.id, flagged)))
      // list-order: by month, then as it happened, then by id for a tie
      .orderBy(
        asc(bill.month),
        asc(bill.id),
        asc(paymentHistory.happenedOn),
        asc(paymentHistory.learntAt),
        asc(paymentHistory.id),
      );
    return rows.map((row) => ({
      bill: {
        churchId: row.churchId === null ? null : ChurchId.from(row.churchId),
        billId: row.billId,
        month: fromDateColumn({ date: row.month }),
        status: row.status,
        forgivenReason: row.forgivenReason,
        totalCentavos: row.totalCentavos,
      },
      chargeId: row.chargeId,
      kind: row.kind,
      amountCentavos: row.amountCentavos,
      happenedOn: fromDateColumn({ date: row.happenedOn }),
    }));
  }

  async listReviewInvoices({
    tx,
  }: BillingStatusReadInput): Promise<ReportedInvoice[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({
        churchId: bill.churchId,
        billId: bill.id,
        month: bill.month,
        status: bill.status,
        forgivenReason: bill.forgivenReason,
        state: serviceInvoice.state,
        createdAt: serviceInvoice.createdAt,
        cancelRequestedAt: serviceInvoice.cancelRequestedAt,
        cancelDeniedAt: serviceInvoice.cancelDeniedAt,
      })
      .from(serviceInvoice)
      .innerJoin(bill, eq(bill.id, serviceInvoice.billId))
      .where(
        and(
          or(
            inArray(serviceInvoice.state, ['waiting', 'sent', 'refused']),
            and(
              eq(serviceInvoice.state, 'authorised'),
              or(
                ne(bill.status, 'paid'),
                isNotNull(serviceInvoice.cancelDeniedAt),
              ),
            ),
          ),
          eq(serviceInvoice.id, BILL_INVOICE_ID),
        ),
      )
      // list-order: by month, then by id for a tie; one row per Bill
      .orderBy(asc(bill.month), asc(bill.id));
    return rows.map((row) => ({
      churchId: row.churchId === null ? null : ChurchId.from(row.churchId),
      billId: row.billId,
      invoice: {
        month: fromDateColumn({ date: row.month }),
        status: row.status,
        forgivenReason: row.forgivenReason,
        state: row.state,
        createdAt: fromDate({ date: row.createdAt }),
        cancelRequestedAt:
          row.cancelRequestedAt && fromDate({ date: row.cancelRequestedAt }),
        cancelDeniedAt:
          row.cancelDeniedAt && fromDate({ date: row.cancelDeniedAt }),
      },
    }));
  }
}
