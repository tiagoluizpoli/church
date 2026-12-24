import { church, courtesyPeriod, moduleTrial } from '@church/db';
import { fromDate, fromDateColumn, toDate, toDateColumn } from '@lunalabs/time';
import { and, asc, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import type {
  ChangeCourtesyEndInput,
  CourtesyEndingDue,
  CourtesyFacts,
  CourtesyRepository,
  FindCourtesyFactsInput,
  ListCourtesyEndingsDueInput,
  MarkCourtesyNoticeSentInput,
  StartCourtesyInput,
} from '../../domain/contracts/infrastructure/courtesy.repository';
import {
  courtesyPeriodsColumn,
  courtesyPeriodsFrom,
} from './courtesy-periods.sql';
import type { DrizzleCourtesyRepositoryInput } from './drizzle-courtesy.repository.types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleCourtesyRepository implements CourtesyRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleCourtesyRepositoryInput) {
    this.db = db;
  }

  async findFacts({
    churchId,
    tx,
  }: FindCourtesyFactsInput): Promise<CourtesyFacts> {
    // list-order: one Church row, then one row per Trial by Module (primary key).
    const rows = await getClient({ db: this.db, tx })
      .select({
        timeZone: church.timezone,
        periods: courtesyPeriodsColumn(church.id),
        module: moduleTrial.module,
        startedAt: moduleTrial.startedAt,
        lastDay: moduleTrial.lastDay,
        chargeableFrom: moduleTrial.chargeableFrom,
      })
      .from(church)
      .leftJoin(moduleTrial, eq(moduleTrial.churchId, church.id))
      .where(eq(church.id, churchId))
      .orderBy(asc(moduleTrial.module));
    const [first] = rows;
    if (!first) throw new Error(`Church ${churchId} not found.`);
    return {
      timeZone: first.timeZone,
      periods: courtesyPeriodsFrom(first.periods),
      trials: rows.flatMap(({ module, startedAt, lastDay, chargeableFrom }) =>
        module === null ||
        startedAt === null ||
        lastDay === null ||
        chargeableFrom === null
          ? []
          : [
              {
                module,
                startedAt: fromDate({ date: startedAt }),
                lastDay: fromDateColumn({ date: lastDay }),
                chargeableFrom: fromDateColumn({ date: chargeableFrom }),
              },
            ],
      ),
    };
  }

  async start({
    churchId,
    startedAt,
    until,
    tx,
  }: StartCourtesyInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .insert(courtesyPeriod)
      .values({
        churchId,
        startedAt: toDate({ instant: startedAt }),
        until: until === null ? null : toDateColumn({ day: until }),
      });
  }

  async changeEnd({ id, until, tx }: ChangeCourtesyEndInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(courtesyPeriod)
      .set({
        until: until === null ? null : toDateColumn({ day: until }),
        endingNoticeSentAt: null,
      })
      .where(eq(courtesyPeriod.id, id));
  }

  async listEndingsDue({
    at,
    noticeDays,
    limit,
    after,
  }: ListCourtesyEndingsDueInput): Promise<CourtesyEndingDue[]> {
    const churchToday = sql`(${toDate({ instant: at })}::timestamptz at time zone ${church.timezone})::date`;
    // list-order: by the period's primary key, the batch cursor.
    const rows = await this.db
      .select({
        id: courtesyPeriod.id,
        churchId: courtesyPeriod.churchId,
        timeZone: church.timezone,
        until: courtesyPeriod.until,
      })
      .from(courtesyPeriod)
      .innerJoin(church, eq(church.id, courtesyPeriod.churchId))
      .where(
        and(
          isNotNull(courtesyPeriod.until),
          isNull(courtesyPeriod.endingNoticeSentAt),
          sql`${churchToday} >= ${courtesyPeriod.until} - ${noticeDays}::integer`,
          sql`${churchToday} <= ${courtesyPeriod.until}`,
          after ? gt(courtesyPeriod.id, after) : undefined,
        ),
      )
      .orderBy(asc(courtesyPeriod.id))
      .limit(limit);
    return rows.flatMap(({ id, churchId, timeZone, until }) =>
      until === null
        ? []
        : [
            {
              id,
              churchId: ChurchId.from(churchId),
              timeZone,
              until: fromDateColumn({ date: until }),
            },
          ],
    );
  }

  async markNoticeSent({
    id,
    until,
    at,
    tx,
  }: MarkCourtesyNoticeSentInput): Promise<boolean> {
    // One statement: a second run waits for the first's row and then finds it marked.
    const updated = await getClient({ db: this.db, tx })
      .update(courtesyPeriod)
      .set({ endingNoticeSentAt: toDate({ instant: at }) })
      .where(
        and(
          eq(courtesyPeriod.id, id),
          eq(courtesyPeriod.until, toDateColumn({ day: until })),
          isNull(courtesyPeriod.endingNoticeSentAt),
        ),
      )
      .returning({ id: courtesyPeriod.id });
    return updated.length > 0;
  }
}
