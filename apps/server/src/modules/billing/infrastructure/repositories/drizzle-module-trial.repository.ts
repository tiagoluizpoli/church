import { moduleTrial } from '@church/db';
import { fromDate, fromDateColumn, toDate, toDateColumn } from '@lunalabs/time';
import { and, asc, eq } from 'drizzle-orm';
import type {
  ListModuleTrialsInput,
  ModuleTrial,
  ModuleTrialRepository,
  SaveChargeableFromInput,
  StartModuleTrialInput,
} from '../../domain/contracts/infrastructure/module-trial.repository';
import type { DrizzleModuleTrialRepositoryInput } from './drizzle-module-trial.repository.types';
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
