import { church, churchModule, moduleTrial } from '@church/db';
import { fromDate, fromDateColumn, toDate, toDateColumn } from '@lunalabs/time';
import { and, asc, between, eq, exists, isNull, sql } from 'drizzle-orm';
import type {
  ListModuleTrialsInput,
  ListTrialNoticeStatesInput,
  MarkTrialNoticeSentInput,
  ModuleTrial,
  ModuleTrialRepository,
  SaveChargeableFromInput,
  StartModuleTrialInput,
  TrialNoticeState,
} from '../../domain/contracts/infrastructure/module-trial.repository';
import {
  courtesyPeriodsColumn,
  courtesyPeriodsFrom,
} from './courtesy-periods.sql';
import type { DrizzleModuleTrialRepositoryInput } from './drizzle-module-trial.repository.types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleModuleTrialRepository implements ModuleTrialRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleModuleTrialRepositoryInput) {
    this.db = db;
  }

  async list({ churchId, tx }: ListModuleTrialsInput): Promise<ModuleTrial[]> {
    // list-order: one row per Church and Module, so the Module orders them all.
    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(moduleTrial)
      .where(eq(moduleTrial.churchId, churchId))
      .orderBy(asc(moduleTrial.module));
    return rows.map(({ module, startedAt, lastDay, chargeableFrom }) => ({
      module,
      startedAt: fromDate({ date: startedAt }),
      lastDay: fromDateColumn({ date: lastDay }),
      chargeableFrom: fromDateColumn({ date: chargeableFrom }),
    }));
  }

  async listNoticeStates({
    lastDayFrom,
    lastDayTo,
    limit,
    after,
  }: ListTrialNoticeStatesInput): Promise<TrialNoticeState[]> {
    // list-order: (church_id, module) is the Trial's primary key.
    const rows = await this.db
      .select({
        churchId: moduleTrial.churchId,
        module: moduleTrial.module,
        timeZone: church.timezone,
        lastDay: moduleTrial.lastDay,
        chargeableFrom: moduleTrial.chargeableFrom,
        noticeDaysSent: moduleTrial.noticeDaysSent,
        periods: courtesyPeriodsColumn(moduleTrial.churchId),
      })
      .from(moduleTrial)
      .innerJoin(church, eq(church.id, moduleTrial.churchId))
      .innerJoin(
        churchModule,
        and(
          eq(churchModule.churchId, moduleTrial.churchId),
          eq(churchModule.module, moduleTrial.module),
          eq(churchModule.isOn, true),
          // A locked Module gets no line on the next Bill: no Trial-ending notice (#1552, O3).
          isNull(churchModule.lockedSince),
        ),
      )
      .where(
        and(
          between(
            moduleTrial.lastDay,
            toDateColumn({ day: lastDayFrom }),
            toDateColumn({ day: lastDayTo }),
          ),
          after
            ? sql`(${moduleTrial.churchId}, ${moduleTrial.module}) > (${after.churchId}, ${after.module})`
            : undefined,
        ),
      )
      .orderBy(asc(moduleTrial.churchId), asc(moduleTrial.module))
      .limit(limit);
    return rows.map(
      ({ churchId, lastDay, chargeableFrom, periods, ...row }) => ({
        ...row,
        courtesyPeriods: courtesyPeriodsFrom(periods),
        churchId: ChurchId.from(churchId),
        lastDay: fromDateColumn({ date: lastDay }),
        chargeableFrom: fromDateColumn({ date: chargeableFrom }),
      }),
    );
  }

  async markNoticeSent({
    churchId,
    module,
    daysBefore,
    tx,
  }: MarkTrialNoticeSentInput): Promise<boolean> {
    const client = getClient({ db: this.db, tx });
    // list-order: an EXISTS test, whose rows are never read.
    const isOnAndUnlocked = client
      .select({ one: sql`1` })
      .from(churchModule)
      .where(
        and(
          eq(churchModule.churchId, churchId),
          eq(churchModule.module, module),
          eq(churchModule.isOn, true),
          // Checked again here: a Lock committed after the list sends no notice (#1552).
          isNull(churchModule.lockedSince),
        ),
      );
    // One statement: a second run waits for the first's row and then finds it sent.
    const updated = await client
      .update(moduleTrial)
      .set({
        noticeDaysSent: sql`array_append(${moduleTrial.noticeDaysSent}, ${daysBefore}::smallint)`,
      })
      .where(
        and(
          eq(moduleTrial.churchId, churchId),
          eq(moduleTrial.module, module),
          sql`not (${daysBefore}::smallint = any(${moduleTrial.noticeDaysSent}))`,
          exists(isOnAndUnlocked),
        ),
      )
      .returning({ churchId: moduleTrial.churchId });
    return updated.length > 0;
  }

  async startIfAbsent({
    churchId,
    module,
    startedAt,
    lastDay,
    chargeableFrom,
    tx,
  }: StartModuleTrialInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .insert(moduleTrial)
      .values({
        churchId,
        module,
        startedAt: toDate({ instant: startedAt }),
        lastDay: toDateColumn({ day: lastDay }),
        chargeableFrom: toDateColumn({ day: chargeableFrom }),
      })
      .onConflictDoNothing();
  }

  async saveChargeableFrom({
    churchId,
    module,
    chargeableFrom,
    tx,
  }: SaveChargeableFromInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(moduleTrial)
      .set({ chargeableFrom: toDateColumn({ day: chargeableFrom }) })
      .where(
        and(eq(moduleTrial.churchId, churchId), eq(moduleTrial.module, module)),
      );
  }
}
