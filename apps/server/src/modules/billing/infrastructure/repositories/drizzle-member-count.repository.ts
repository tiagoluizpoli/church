import { church, member, memberCount } from '@church/db';
import { fromDate, fromDateColumn, toDate, toDateColumn } from '@lunalabs/time';
import { and, asc, count, desc, eq, gt, inArray, max, sql } from 'drizzle-orm';
import type {
  ChurchCountState,
  CountMembersInput,
  FindHighestCountInput,
  ListCountStatesInput,
  MarkRangeNoticeSentInput,
  MemberCountRepository,
  SaveCountInput,
  SavedCount,
} from '../../domain/contracts/infrastructure/member-count.repository';
import {
  courtesyPeriodsColumn,
  courtesyPeriodsFrom,
} from './courtesy-periods.sql';
import type { DrizzleMemberCountRepositoryInput } from './drizzle-member-count.repository.types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** Reads the `member` table itself: Membership code knows nothing of billing. */
export class DrizzleMemberCountRepository implements MemberCountRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleMemberCountRepositoryInput) {
    this.db = db;
  }

  async countLive({ churchId, tx }: CountMembersInput): Promise<number> {
    // list-order: an aggregate
    const [row] = await getClient({ db: this.db, tx })
      .select({ value: count() })
      .from(member)
      .where(eq(member.organizationId, churchId));
    return row?.value ?? 0;
  }

  async findHighest({
    churchId,
    month,
    tx,
  }: FindHighestCountInput): Promise<number | null> {
    // list-order: one row per Church and month
    const [row] = await getClient({ db: this.db, tx })
      .select({ highestCount: memberCount.highestCount })
      .from(memberCount)
      .where(
        and(
          eq(memberCount.churchId, churchId),
          eq(memberCount.month, toDateColumn({ day: month })),
        ),
      );
    return row?.highestCount ?? null;
  }

  async listCountStates({
    limit,
    after,
  }: ListCountStatesInput): Promise<ChurchCountState[]> {
    const churches = await this.db
      .select({
        id: church.id,
        timeZone: church.timezone,
        periods: courtesyPeriodsColumn(church.id),
      })
      .from(church)
      .where(after ? gt(church.id, after) : undefined)
      .orderBy(asc(church.id))
      .limit(limit);
    if (churches.length === 0) return [];
    const ids = churches.map(({ id }) => id);
    // list-order: one row per Church, read into a map
    const lastCounts = await this.db
      .selectDistinctOn([memberCount.churchId], {
        churchId: memberCount.churchId,
        month: memberCount.month,
        countedAt: memberCount.countedAt,
      })
      .from(memberCount)
      .where(inArray(memberCount.churchId, ids))
      .orderBy(memberCount.churchId, desc(memberCount.month));
    // list-order: an aggregate per Church, read into a map
    const newestMembers = await this.db
      .select({ churchId: member.organizationId, at: max(member.createdAt) })
      .from(member)
      .where(inArray(member.organizationId, ids))
      .groupBy(member.organizationId);
    return churches.map(({ id, timeZone, periods }) => {
      const last = lastCounts.find((row) => row.churchId === id);
      const newest = newestMembers.find((row) => row.churchId === id)?.at;
      return {
        churchId: ChurchId.from(id),
        timeZone,
        lastCount: last
          ? {
              month: fromDateColumn({ date: last.month }),
              countedAt: fromDate({ date: last.countedAt }),
            }
          : null,
        newestMemberAt: newest ? fromDate({ date: newest }) : null,
        courtesyPeriods: courtesyPeriodsFrom(periods),
      };
    });
  }

  async saveCount({
    churchId,
    month,
    count: value,
    countedAt,
    tx,
  }: SaveCountInput): Promise<SavedCount> {
    const [saved] = await getClient({ db: this.db, tx })
      .insert(memberCount)
      .values({
        churchId,
        month: toDateColumn({ day: month }),
        highestCount: value,
        countedAt: toDate({ instant: countedAt }),
      })
      .onConflictDoUpdate({
        target: [memberCount.churchId, memberCount.month],
        set: {
          highestCount: sql`greatest(${memberCount.highestCount}, excluded.highest_count)`,
          countedAt: sql`excluded.counted_at`,
        },
      })
      .returning({
        highestCount: memberCount.highestCount,
        rangeNoticesSent: memberCount.rangeNoticesSent,
      });
    if (!saved) throw new Error('The member count was not saved.');
    return saved;
  }

  async markRangeNoticeSent({
    churchId,
    month,
    key,
    tx,
  }: MarkRangeNoticeSentInput): Promise<boolean> {
    // One statement: a second run waits for the first's row and then finds it sent.
    const updated = await getClient({ db: this.db, tx })
      .update(memberCount)
      .set({
        rangeNoticesSent: sql`array_append(${memberCount.rangeNoticesSent}, ${key}::text)`,
      })
      .where(
        and(
          eq(memberCount.churchId, churchId),
          eq(memberCount.month, toDateColumn({ day: month })),
          sql`not (${key}::text = any(${memberCount.rangeNoticesSent}))`,
        ),
      )
      .returning({ churchId: memberCount.churchId });
    return updated.length > 0;
  }
}
