import {
  bill,
  charge,
  church,
  churchModule,
  debtReminder,
  graceTimeline,
  member,
  notification,
  outboxMessage,
} from '@church/db';
import {
  calendarDayBounds,
  fromDate,
  fromDateColumn,
  parseCalendarDay,
  toDate,
  toDateColumn,
  today,
} from '@lunalabs/time';
import {
  and,
  asc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  lt,
  notExists,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type {
  GraceRepository,
  HasFailedAttemptNoticeSinceInput,
  HasTurnOffNoticeOnInput,
  ListChurchesWithUnpaidDueInput,
  ListUnpaidDueInput,
  RecordDebtReminderInput,
  RecordGraceNoticeInput,
  RecordLockAskedInput,
  UnpaidDueBills,
} from '../../domain/contracts/infrastructure/grace.repository';
import type { DrizzleGraceRepositoryInput } from './drizzle-grace.repository.types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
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
    // By its members, for the inbox index, which starts with the person.
    const churchMembers = client
      .select({ userId: member.userId })
      .from(member)
      .where(eq(member.organizationId, bill.churchId));
    const namedLockDay = sql`to_char(${graceTimeline.namedLockOn}, 'YYYY-MM-DD')`;
    // A bell never names an earlier day than the notice was queued with, and
    // an earlier timeline's named one before this timeline's.
    const arrivedLockDay = client
      .select({ lockOn: sql`max(${notification.data}->>'lockOn')` })
      .from(notification)
      .where(
        and(
          inArray(notification.userId, churchMembers),
          eq(notification.churchId, bill.churchId),
          eq(notification.kind, 'bill_overdue'),
          sql`${notification.data}->>'billId' = ${bill.id}::text`,
          sql`${notification.data}->>'stage' = 'last'`,
          sql`${notification.data}->>'lockOn' >= ${namedLockDay}`,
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
        firstNoticeSentAt: graceTimeline.firstNoticeSentAt,
        reminderSentAt: graceTimeline.reminderSentAt,
        lastNoticeSentAt: graceTimeline.lastNoticeSentAt,
        namedLockOn: graceTimeline.namedLockOn,
        // Once the Lock was asked, its day stays, whoever deleted their bell.
        arrivedLockOn: sql<string | null>`case
          when ${graceTimeline.namedLockOn} is null then null
          when ${graceTimeline.lockAskedAt} is null then (${arrivedLockDay})
          else coalesce((${arrivedLockDay}), ${namedLockDay})
        end`,
        lockAskedAt: graceTimeline.lockAskedAt,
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
              firstNoticeSentAt:
                row.firstNoticeSentAt &&
                fromDate({ date: row.firstNoticeSentAt }),
              reminderSentAt:
                row.reminderSentAt && fromDate({ date: row.reminderSentAt }),
              lastNoticeSentAt:
                row.lastNoticeSentAt &&
                fromDate({ date: row.lastNoticeSentAt }),
              namedLockOn:
                row.namedLockOn && fromDateColumn({ date: row.namedLockOn }),
              arrivedLockOn:
                row.arrivedLockOn === null
                  ? null
                  : parseCalendarDay({ value: row.arrivedLockOn }),
              lockAskedAt:
                row.lockAskedAt && fromDate({ date: row.lockAskedAt }),
            }
          : null,
      })),
    };
  }

  async listChurchesWithUnpaidDue({
    at,
    limit,
    after,
  }: ListChurchesWithUnpaidDueInput): Promise<ChurchId[]> {
    // A day early in a time zone ahead of UTC: overdue is days later anyway.
    const utcToday = today({ instant: at, timeZone: 'UTC' });
    // list-order: distinct Church ids, ordered by that one column: the batch cursor
    const rows = await this.db
      .selectDistinct({ churchId: bill.churchId })
      .from(bill)
      .where(
        and(
          eq(bill.status, 'unpaid'),
          lt(bill.dueOn, toDateColumn({ day: utcToday })),
          isNotNull(bill.churchId),
          after ? gt(bill.churchId, after) : undefined,
        ),
      )
      .orderBy(asc(bill.churchId))
      .limit(limit);
    return rows.flatMap(({ churchId }) =>
      churchId ? [ChurchId.from(churchId)] : [],
    );
  }

  async hasFailedAttemptNoticeSince({
    churchId,
    billId,
    since,
    tx,
  }: HasFailedAttemptNoticeSinceInput): Promise<boolean> {
    const [found] = await getClient({ db: this.db, tx })
      .select({ id: outboxMessage.id })
      .from(outboxMessage)
      .where(
        and(
          // The Church first: the outbox's index on it narrows the read.
          eq(outboxMessage.churchId, churchId),
          eq(outboxMessage.kind, 'notification'),
          sql`${outboxMessage.payload}->>'kind' = 'payment_attempt_failed'`,
          sql`${outboxMessage.payload}->'data'->>'billId' = ${billId}`,
          sql`${outboxMessage.payload}->'data'->>'attemptedOn' >= ${since}`,
        ),
      )
      .limit(1);
    return found !== undefined;
  }

  async hasTurnOffNoticeOn({
    churchId,
    day,
    timeZone,
    tx,
  }: HasTurnOffNoticeOnInput): Promise<boolean> {
    const { start, end } = calendarDayBounds({ day, timeZone });
    const appliedAt = sql`(${outboxMessage.payload}->'data'->>'appliedAt')::timestamptz`;
    const [found] = await getClient({ db: this.db, tx })
      .select({ id: outboxMessage.id })
      .from(outboxMessage)
      .where(
        and(
          // The Church first: the outbox's index on it narrows the read.
          eq(outboxMessage.churchId, churchId),
          eq(outboxMessage.kind, 'notification'),
          sql`${outboxMessage.payload}->>'kind' = 'module_turned_off'`,
          sql`${appliedAt} >= ${toDate({ instant: start })}::timestamptz`,
          sql`${appliedAt} < ${toDate({ instant: end })}::timestamptz`,
        ),
      )
      .limit(1);
    return found !== undefined;
  }

  async recordLockAsked({
    billId,
    startsOn,
    at,
    tx,
  }: RecordLockAskedInput): Promise<void> {
    // The last notice wrote the row: only a timeline that named a Lock date gets here.
    await getClient({ db: this.db, tx })
      .update(graceTimeline)
      .set({ lockAskedAt: toDate({ instant: at }) })
      .where(
        and(
          eq(graceTimeline.billId, billId),
          eq(graceTimeline.startsOn, toDateColumn({ day: startsOn })),
        ),
      );
  }

  async recordGraceNotice({
    billId,
    startsOn,
    notice,
    at,
    tx,
  }: RecordGraceNoticeInput): Promise<void> {
    const sentAt = toDate({ instant: at });
    const sent =
      notice.stage === 'last'
        ? {
            lastNoticeSentAt: sentAt,
            namedLockOn: toDateColumn({ day: notice.namedLockOn }),
          }
        : notice.stage === 'first'
          ? { firstNoticeSentAt: sentAt }
          : { reminderSentAt: sentAt };
    await getClient({ db: this.db, tx })
      .insert(graceTimeline)
      .values({ billId, startsOn: toDateColumn({ day: startsOn }), ...sent })
      .onConflictDoUpdate({
        target: [graceTimeline.billId, graceTimeline.startsOn],
        set: sent,
      });
  }

  async recordDebtReminder({
    churchId,
    month,
    at,
    tx,
  }: RecordDebtReminderInput): Promise<boolean> {
    const written = await getClient({ db: this.db, tx })
      .insert(debtReminder)
      .values({
        churchId,
        month: toDateColumn({ day: month }),
        sentAt: toDate({ instant: at }),
      })
      .onConflictDoNothing()
      .returning({ churchId: debtReminder.churchId });
    return written.length > 0;
  }
}
