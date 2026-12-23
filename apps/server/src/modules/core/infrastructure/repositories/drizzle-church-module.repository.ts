import { churchModule, identityAudit } from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { and, asc, eq, isNotNull, isNull, min, or, sql } from 'drizzle-orm';
import { ChurchId } from '../../domain/branded-ids/church-id';
import { UserId } from '../../domain/branded-ids/user-id';
import type {
  ChurchModuleRepository,
  ChurchTurningOff,
  ListChurchesTurningOffInput,
  ListChurchModulesInput,
  SaveChurchModuleInput,
  SaveModuleLatestInput,
  SaveModuleOffInput,
  SaveModuleStateInput,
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

/** No turn-off waits; the kind goes back to its default, unread until one does. */
const NOT_TURNING_OFF = {
  offRequestedAt: null,
  offAppliesNotBefore: null,
  offLatestAt: null,
  offRequestedById: null,
  offKind: 'requested' as const,
};

/** Not locked, and no Lock waits. */
const NOT_LOCKED = {
  lockedSince: null,
  lockRequestedAt: null,
  lockLatestAt: null,
};

/** Nothing waits and nothing is locked: a Module turned on or off. */
const NOTHING_WAITS = { ...NOT_TURNING_OFF, ...NOT_LOCKED };

function toEntity({
  module,
  isOn,
  offRequestedAt,
  offAppliesNotBefore,
  offLatestAt,
  offRequestedById,
  offKind,
  lockedSince,
  lockRequestedAt,
  lockLatestAt,
}: ChurchModuleRow): ChurchModule {
  // One the previous application asked for has no month's end to wait for,
  // and the column's default kind, `requested`.
  const appliesNotBefore = offAppliesNotBefore ?? offRequestedAt;
  const turningOff =
    offRequestedAt && appliesNotBefore
      ? {
          kind: offKind,
          requestedAt: fromDate({ date: offRequestedAt }),
          appliesNotBefore: fromDate({ date: appliesNotBefore }),
          latestAt: offLatestAt && fromDate({ date: offLatestAt }),
          requestedById: offRequestedById
            ? UserId.from(offRequestedById)
            : null,
        }
      : null;
  // Set together: `church_module_lock_check`.
  const lockWaiting =
    lockRequestedAt && lockLatestAt
      ? {
          requestedAt: fromDate({ date: lockRequestedAt }),
          latestAt: fromDate({ date: lockLatestAt }),
        }
      : null;
  return {
    module,
    isOn,
    turningOff,
    lockedSince: lockedSince && fromDate({ date: lockedSince }),
    lockWaiting,
  };
}

/** A stored row as the Module's state, for a report that reads many Churches. */
export { toEntity as churchModuleOf };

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
    const {
      churchId,
      offLatestAt,
      offRequestedAt,
      offAppliesNotBefore,
      lockRequestedAt,
      lockLatestAt,
    } = churchModule;
    // A turn-off no look found due yet falls due at its earliest; `least`
    // passes over a null.
    const firstLatestAt = min(
      sql`least(coalesce(${offLatestAt}, ${offAppliesNotBefore}, ${offRequestedAt}), ${lockLatestAt})`,
    );
    // One waiting for the month's end isn't locked for nothing until then; a
    // waiting Lock is due when asked.
    const mayApply = sql`bool_or(${lockRequestedAt} is not null or (${offRequestedAt} is not null and (${offAppliesNotBefore} is null or ${offAppliesNotBefore} <= ${toDate({ instant: at })})))`;
    // As text: a Date would drop what the column keeps below a millisecond, and
    // the next batch would start with the last one again.
    const past =
      after &&
      sql`(${firstLatestAt}, ${churchId}) > (${after.firstLatestAt}::timestamptz, ${after.churchId}::uuid)`;
    // list-order: one row per Church, grouped by the id the order ends in
    const rows = await this.db
      .select({ churchId, firstLatestAt: sql<string>`${firstLatestAt}::text` })
      .from(churchModule)
      .where(or(isNotNull(offRequestedAt), isNotNull(lockRequestedAt)))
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
      ...NOTHING_WAITS,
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
      values: { isOn: false, changedAt, ...NOTHING_WAITS },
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
        offLatestAt: latestAt && toDate({ instant: latestAt }),
        offRequestedById: actorId,
        offKind: 'requested',
      },
    });
    const action = 'module_turn_off_requested';
    const facts = { appliesNotBefore, ...(latestAt && { latestAt }) };
    await this.writeAudit({ change, action, facts });
  }

  async saveTurnOffCancellation(change: SaveChurchModuleInput): Promise<void> {
    await this.write({ change, values: NOT_TURNING_OFF });
    await this.writeAudit({ change, action: 'module_turn_off_cancelled' });
  }

  async saveTurnOffLatest({
    latestAt,
    ...change
  }: SaveModuleLatestInput): Promise<void> {
    await this.write({
      change,
      values: { offLatestAt: toDate({ instant: latestAt }) },
      when: and(
        isNotNull(churchModule.offRequestedAt),
        isNull(churchModule.offLatestAt),
      ),
    });
  }

  async saveAutomaticTurnOffRequest({
    latestAt,
    ...change
  }: SaveModuleLatestInput): Promise<void> {
    const at = toDate({ instant: change.at });
    await this.write({
      change,
      values: {
        offRequestedAt: at,
        offAppliesNotBefore: at,
        offLatestAt: toDate({ instant: latestAt }),
        offRequestedById: null,
        offKind: 'automatic',
      },
      when: and(
        eq(churchModule.isOn, true),
        isNull(churchModule.offRequestedAt),
      ),
    });
  }

  async saveLockRequest({
    latestAt,
    ...change
  }: SaveModuleLatestInput): Promise<void> {
    await this.write({
      change,
      values: {
        lockRequestedAt: toDate({ instant: change.at }),
        lockLatestAt: toDate({ instant: latestAt }),
      },
      when: and(
        eq(churchModule.isOn, true),
        isNull(churchModule.lockedSince),
        isNull(churchModule.lockRequestedAt),
      ),
    });
  }

  async saveLocked(change: SaveModuleStateInput): Promise<void> {
    await this.write({
      change,
      values: {
        ...NOT_LOCKED,
        lockedSince: toDate({ instant: change.at }),
      },
      when: eq(churchModule.isOn, true),
    });
  }

  async saveUnlocked(change: SaveModuleStateInput): Promise<void> {
    await this.write({ change, values: NOT_LOCKED });
    await this.write({
      change,
      values: NOT_TURNING_OFF,
      when: eq(churchModule.offKind, 'automatic'),
    });
  }

  private async write({
    change: { churchId, module, clearance, tx },
    values,
    when,
  }: WriteChurchModuleInput): Promise<void> {
    assertModulesChangeCleared({ clearance, churchId, tx });
    await getClient({ db: this.db, tx })
      .update(churchModule)
      .set(values)
      .where(
        and(
          eq(churchModule.churchId, churchId),
          eq(churchModule.module, module),
          when,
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
