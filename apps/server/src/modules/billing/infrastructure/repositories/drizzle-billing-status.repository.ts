import {
  bill,
  charge,
  church,
  churchModule,
  memberCount,
  moduleTrial,
  organization,
  paymentHistory,
} from '@church/db';
import { fromDate, fromDateColumn, toDateColumn } from '@lunalabs/time';
import { and, asc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import type {
  BillingStatusRepository,
  ListReportedMemberCountsInput,
  ListReportedModulesInput,
  ReportedChurch,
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
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { churchModuleOf } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleBillingStatusRepository implements BillingStatusRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleBillingStatusRepositoryInput) {
    this.db = db;
  }

  async listChurches(): Promise<ReportedChurch[]> {
    const rows = await this.db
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
  }: ListReportedModulesInput): Promise<ReportedModule[]> {
    // list-order: the primary key
    const rows = await this.db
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
  }: ListReportedModulesInput): Promise<ReportedTrial[]> {
    // list-order: read into a map by Church and Module
    const rows = await this.db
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

  async listUnpaidBills(): Promise<ReportedUnpaidBill[]> {
    const firstCharge = this.db
      .select({ createdAt: sql`min(${charge.createdAt})` })
      .from(charge)
      .where(eq(charge.billId, bill.id));
    // list-order: only summed and the largest taken, so order does not matter
    const rows = await this.db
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
  }: ListReportedMemberCountsInput): Promise<ReportedMemberCount[]> {
    const dates = months.map((day) => toDateColumn({ day }));
    // list-order: one row per Church and month, read into a map
    const rows = await this.db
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

  async listReviewPayments(): Promise<ReportedPayment[]> {
    const flagged = this.db
      .select({ billId: paymentHistory.billId })
      .from(paymentHistory)
      .where(inArray(paymentHistory.kind, ['paid-twice', 'partial-refund']));
    const rows = await this.db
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
      .where(
        and(
          isNotNull(bill.churchId),
          or(eq(bill.status, 'forgiven'), inArray(bill.id, flagged)),
        ),
      )
      // list-order: by month, then as it happened, then by id for a tie
      .orderBy(
        asc(bill.month),
        asc(bill.id),
        asc(paymentHistory.happenedOn),
        asc(paymentHistory.learntAt),
        asc(paymentHistory.id),
      );
    return rows.flatMap((row) => {
      if (row.churchId === null) return [];
      return [
        {
          bill: {
            churchId: ChurchId.from(row.churchId),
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
        },
      ];
    });
  }
}
