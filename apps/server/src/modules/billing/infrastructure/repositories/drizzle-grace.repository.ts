import { bill, charge, church, churchModule, graceTimeline } from '@church/db';
import { fromDate, fromDateColumn, toDate } from '@lunalabs/time';
import {
  and,
  asc,
  eq,
  exists,
  gt,
  isNotNull,
  notExists,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type {
  GraceRepository,
  ListUnpaidDueInput,
  UnpaidDueBills,
} from '../../domain/contracts/infrastructure/grace.repository';
import type { DrizzleGraceRepositoryInput } from './drizzle-grace.repository.types';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleGraceRepository implements GraceRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleGraceRepositoryInput) {
    this.db = db;
  }

  async listUnpaidDue({
    churchId,
    at,
    tx,
  }: ListUnpaidDueInput): Promise<UnpaidDueBills> {
    const client = getClient({ db: this.db, tx });
    const localToday = sql`(${toDate({ instant: at })}::timestamptz at time zone ${church.timezone})::date`;
    const firstCharge = client
      .select({ createdAt: sql`min(${charge.createdAt})` })
      .from(charge)
      .where(eq(charge.billId, bill.id));
    const newer = alias(graceTimeline, 'newer_grace_timeline');
    const newerTimeline = client
      .select({ id: newer.id })
      .from(newer)
      .where(
        and(
          eq(newer.billId, graceTimeline.billId),
          gt(newer.startsOn, graceTimeline.startsOn),
        ),
      );
    // Only a Module a Church turns on or off has a row: each one costs money.
    const paidModulesOn = client
      .select({ module: churchModule.module })
      .from(churchModule)
      .where(
        and(
          eq(churchModule.churchId, bill.churchId),
          eq(churchModule.isOn, true),
        ),
      );
    const rows = await client
      .select({
        billId: bill.id,
        month: bill.month,
        totalCentavos: bill.totalCentavos,
        dueOn: bill.dueOn,
        hasPayer: isNotNull(bill.payerLegalName).mapWith(Boolean),
        payerAttachedAt: bill.payerAttachedAt,
        firstChargeAt: sql`(${firstCharge})`.mapWith(charge.createdAt),
        backToUnpaidAt: bill.backToUnpaidAt,
        timelineStartsOn: graceTimeline.startsOn,
        lastNoticeSentAt: graceTimeline.lastNoticeSentAt,
        namedLockOn: graceTimeline.namedLockOn,
        timeZone: church.timezone,
        hasPaidModuleOn: exists(paidModulesOn).mapWith(Boolean),
      })
      .from(bill)
      .innerJoin(church, eq(church.id, bill.churchId))
      .leftJoin(
        graceTimeline,
        and(eq(graceTimeline.billId, bill.id), notExists(newerTimeline)),
      )
      .where(
        and(
          eq(bill.churchId, churchId),
          eq(bill.status, 'unpaid'),
          sql`${bill.dueOn} <= ${localToday}`,
        ),
      )
      // list-order: oldest due day first, then by id for a tie
      .orderBy(asc(bill.dueOn), asc(bill.id));
    const [first] = rows;
    return {
      timeZone: first?.timeZone ?? null,
      hasPaidModuleOn: first?.hasPaidModuleOn ?? false,
      bills: rows.map((row) => ({
        billId: row.billId,
        month: fromDateColumn({ date: row.month }),
        totalCentavos: row.totalCentavos,
        dueOn: fromDateColumn({ date: row.dueOn }),
        hasPayer: row.hasPayer,
        payerAttachedAt:
          row.payerAttachedAt && fromDate({ date: row.payerAttachedAt }),
        firstChargeAt:
          row.firstChargeAt && fromDate({ date: row.firstChargeAt }),
        backToUnpaidAt:
          row.backToUnpaidAt && fromDate({ date: row.backToUnpaidAt }),
        timeline: row.timelineStartsOn
          ? {
              startsOn: fromDateColumn({ date: row.timelineStartsOn }),
              lastNoticeSentAt:
                row.lastNoticeSentAt &&
                fromDate({ date: row.lastNoticeSentAt }),
              namedLockOn:
                row.namedLockOn && fromDateColumn({ date: row.namedLockOn }),
            }
          : null,
      })),
    };
  }
}
