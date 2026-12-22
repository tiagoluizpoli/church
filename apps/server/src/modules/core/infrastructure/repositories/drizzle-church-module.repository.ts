import { churchModule, identityAudit } from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { and, asc, eq, isNotNull, min, sql } from 'drizzle-orm';
import { ChurchId } from '../../domain/branded-ids/church-id';
import { UserId } from '../../domain/branded-ids/user-id';
import type {
  ChurchModuleRepository,
  ChurchTurningOff,
  ListChurchesTurningOffInput,
  ListChurchModulesInput,
  SaveChurchModuleInput,
  SaveModuleOffInput,
  SaveModuleTurnOffRequestInput,
} from '../../domain/contracts/infrastructure/church-module.repository';
import type { ChurchModule } from '../../domain/entities/church-module';
import { assertModulesChangeCleared } from '../../domain/services/modules/modules-change-clearance';
import { selectModulesOn } from '../auth/drizzle-authority-actor-resolver';
import type {
  ChurchModuleRow,
  DrizzleChurchModuleRepositoryInput,
  ModuleOnRow,
  WriteChurchModuleAuditInput,
  WriteChurchModuleInput,
} from './drizzle-church-module.repository.types';
import { getClient } from './helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** Nothing waits: every state but a turn-off asked for. */
const NOT_WAITING = {
  offRequestedAt: null,
  offAppliesNotBefore: null,
  offLatestAt: null,
  offRequestedById: null,
};

function toEntity({
  module,
  isOn,
  offRequestedAt,
  offAppliesNotBefore,
  offLatestAt,
  offRequestedById,
}: ChurchModuleRow): ChurchModule {
  // Set together: `church_module_off_waiting_check`. One the previous
  // application asked for has no month's end to wait for.
  const appliesNotBefore = offAppliesNotBefore ?? offRequestedAt;
  const turningOff =
    offRequestedAt && offLatestAt && appliesNotBefore
      ? {
          requestedAt: fromDate({ date: offRequestedAt }),
          appliesNotBefore: fromDate({ date: appliesNotBefore }),
          latestAt: fromDate({ date: offLatestAt }),
          requestedById: offRequestedById
            ? UserId.from(offRequestedById)
            : null,
        }
      : null;
  return { module, isOn, turningOff };
}

/**
 * Each Church's Modules, every change audited in `identity_audit` but a
 * turn-off the job applies for an asker whose User is gone.
 */
export class DrizzleChurchModuleRepository implements ChurchModuleRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleChurchModuleRepositoryInput) {
    this.db = db;
  }

  async list({
    churchId,
    tx,
  }: ListChurchModulesInput): Promise<ChurchModule[]> {
    // list-order: the module is the primary key within one Church
    const rows = await getClient({ db: this.db, tx })
      .select()
      .from(churchModule)
      .where(eq(churchModule.churchId, churchId))
      .orderBy(asc(churchModule.module));
    return rows.map(toEntity);
  }

  async listOn({ churchId, tx }: ListChurchModulesInput): Promise<string[]> {
    const { rows } = await getClient({ db: this.db, tx }).execute<ModuleOnRow>(
      selectModulesOn({ churchId }),
    );
    return rows.map(({ module }) => module);
  }

  async listTurningOff({
    at,
    limit,
    after,
  }: ListChurchesTurningOffInput): Promise<ChurchTurningOff[]> {
    const { churchId, offLatestAt, offRequestedAt, offAppliesNotBefore } =
      churchModule;
    const firstLatestAt = min(offLatestAt);
    // One waiting for the month's end isn't locked for nothing until then.
    const mayApply = sql`bool_or(${offAppliesNotBefore} is null or ${offAppliesNotBefore} <= ${toDate({ instant: at })})`;
    // As text: a Date would drop what the column keeps below a millisecond, and
    // the next batch would start with the last one again.
    const past =
      after &&
      sql`(${firstLatestAt}, ${churchId}) > (${after.firstLatestAt}::timestamptz, ${after.churchId}::uuid)`;
    // list-order: one row per Church, grouped by the id the order ends in
    const rows = await this.db
      .select({ churchId, firstLatestAt: sql<string>`${firstLatestAt}::text` })
      .from(churchModule)
      .where(isNotNull(offRequestedAt))
      .groupBy(churchId)
      .having(and(mayApply, past))
      .orderBy(asc(firstLatestAt), asc(churchId))
      .limit(limit);
    return rows.map((row) => ({
      ...row,
      churchId: ChurchId.from(row.churchId),
    }));
  }

  async saveOn(change: SaveChurchModuleInput): Promise<void> {
    const { churchId, module, at, clearance, tx } = change;
    assertModulesChangeCleared({ clearance, churchId, tx });
    const on = {
      isOn: true,
      changedAt: toDate({ instant: at }),
      ...NOT_WAITING,
    };
    await getClient({ db: this.db, tx })
      .insert(churchModule)
      .values({ churchId, module, ...on })
      .onConflictDoUpdate({
        target: [churchModule.churchId, churchModule.module],
        set: on,
      });
    await this.writeAudit({ change, action: 'module_turned_on' });
  }

  async saveOff(change: SaveModuleOffInput): Promise<void> {
    const { actorId } = change;
    const changedAt = toDate({ instant: change.at });
    await this.write({
      change,
      values: { isOn: false, changedAt, ...NOT_WAITING },
    });
    if (!actorId) return;
    await this.writeAudit({
      change: { ...change, actorId },
      action: 'module_turned_off',
    });
  }

  async saveTurnOffRequest({
    appliesNotBefore,
    latestAt,
    ...change
  }: SaveModuleTurnOffRequestInput): Promise<void> {
    const { actorId, at } = change;
    await this.write({
      change,
      values: {
        offRequestedAt: toDate({ instant: at }),
        offAppliesNotBefore: toDate({ instant: appliesNotBefore }),
        offLatestAt: toDate({ instant: latestAt }),
        offRequestedById: actorId,
      },
    });
    const action = 'module_turn_off_requested';
    const facts = { appliesNotBefore, latestAt };
    await this.writeAudit({ change, action, facts });
  }

  async saveTurnOffCancellation(change: SaveChurchModuleInput): Promise<void> {
    await this.write({ change, values: NOT_WAITING });
    await this.writeAudit({ change, action: 'module_turn_off_cancelled' });
  }

  private async write({
    change: { churchId, module, clearance, tx },
    values,
  }: WriteChurchModuleInput): Promise<void> {
    assertModulesChangeCleared({ clearance, churchId, tx });
    await getClient({ db: this.db, tx })
      .update(churchModule)
      .set(values)
      .where(
        and(
          eq(churchModule.churchId, churchId),
          eq(churchModule.module, module),
        ),
      );
  }

  private async writeAudit({
    change: { churchId, module, actorId, correlationId, at, tx },
    action,
    facts,
  }: WriteChurchModuleAuditInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .insert(identityAudit)
      .values({
        churchId,
        actorId,
        action,
        details: { module, ...facts },
        correlationId,
        timestamp: toDate({ instant: at }),
      });
  }
}
