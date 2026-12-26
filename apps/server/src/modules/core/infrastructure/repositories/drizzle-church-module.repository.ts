import { church, churchModule, identityAudit } from '@church/db';
import {
  fromDate,
  type Instant,
  parseCalendarDay,
  toDate,
} from '@lunalabs/time';
import {
  and,
  asc,
  eq,
  gt,
  isNotNull,
  isNull,
  min,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { ChurchId } from '../../domain/branded-ids/church-id';
import { UserId } from '../../domain/branded-ids/user-id';
import type {
  ChurchModuleRepository,
  ChurchTurningOff,
  FindModuleRecordInput,
  ListChurchesHeldForDebtInput,
  ListChurchesTurningOffInput,
  ListChurchModulesInput,
  ListModulesOffInput,
  OffModuleRecord,
  SaveChurchModuleInput,
  SaveModuleDataDeletedInput,
  SaveModuleLatestInput,
  SaveModuleOffInput,
  SaveModuleStateInput,
  SaveModuleTurnOffRequestInput,
  SaveRetentionMarkInput,
  SaveRetentionWarningCountedInput,
  SaveRetentionWarningQueuedInput,
} from '../../domain/contracts/infrastructure/church-module.repository';
import type { ChurchModule } from '../../domain/entities/church-module';
import { assertModulesChangeCleared } from '../../domain/services/modules/modules-change-clearance';
import { selectModulesOn } from '../auth/drizzle-authority-actor-resolver';
import type {
  ChurchModuleRow,
  DrizzleChurchModuleRepositoryInput,
  InstantOfInput,
  ModuleOnRow,
  WriteChurchModuleAuditInput,
  WriteChurchModuleInput,
  WriteRetentionInput,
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
  changedAt,
  dataDeletedAt,
  retentionFrom,
  retentionDeletionOn,
  retentionFirstQueuedAt,
  retentionLastQueuedAt,
  retentionFirstWarnedAt,
  retentionLastWarnedAt,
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
    changedAt: fromDate({ date: changedAt }),
    turningOff,
    lockedSince: instantOf({ date: lockedSince }),
    lockWaiting,
    dataDeletedAt: instantOf({ date: dataDeletedAt }),
    retention: {
      from: instantOf({ date: retentionFrom }),
      deletionOn: retentionDeletionOn
        ? parseCalendarDay({ value: retentionDeletionOn })
        : null,
      firstQueuedAt: instantOf({ date: retentionFirstQueuedAt }),
      lastQueuedAt: instantOf({ date: retentionLastQueuedAt }),
      firstWarnedAt: instantOf({ date: retentionFirstWarnedAt }),
      lastWarnedAt: instantOf({ date: retentionLastWarnedAt }),
    },
  };
}

/** No retention warning stored: the marks start again. */
const NO_RETENTION_MARKS = {
  retentionFrom: null,
  retentionDeletionOn: null,
  retentionFirstQueuedAt: null,
  retentionLastQueuedAt: null,
  retentionFirstWarnedAt: null,
  retentionLastWarnedAt: null,
};

function instantOf({ date }: InstantOfInput): Instant | null {
  return date && fromDate({ date });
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

  async listHeldForDebt({
    limit,
    after,
  }: ListChurchesHeldForDebtInput): Promise<ChurchId[]> {
    const { churchId, lockedSince, lockRequestedAt, offRequestedAt, offKind } =
      churchModule;
    // list-order: one row per Church, by the id the batch continues from
    const rows = await this.db
      .selectDistinct({ churchId })
      .from(churchModule)
      .where(
        and(
          or(
            isNotNull(lockedSince),
            isNotNull(lockRequestedAt),
            and(isNotNull(offRequestedAt), eq(offKind, 'automatic')),
          ),
          after && gt(churchId, after),
        ),
      )
      .orderBy(asc(churchId))
      .limit(limit);
    return rows.map((row) => ChurchId.from(row.churchId));
  }

  async listOff({
    limit,
    after,
  }: ListModulesOffInput): Promise<OffModuleRecord[]> {
    const { churchId, module, isOn } = churchModule;
    const past =
      after &&
      or(
        gt(churchId, after.churchId),
        and(eq(churchId, after.churchId), gt(module, after.module)),
      );
    // list-order: the Church and the Module are the primary key
    const rows = await this.db
      .select({ row: churchModule, timeZone: church.timezone })
      .from(churchModule)
      .innerJoin(church, eq(church.id, churchId))
      .where(and(eq(isOn, false), past))
      .orderBy(asc(churchId), asc(module))
      .limit(limit);
    return rows.map(({ row, timeZone }) => ({
      churchId: ChurchId.from(row.churchId),
      module: row.module,
      timeZone,
      record: toEntity(row),
    }));
  }

  async findWithTimeZone({
    churchId,
    module,
    tx,
  }: FindModuleRecordInput): Promise<OffModuleRecord | null> {
    // list-order: one row by its primary key
    const [found] = await getClient({ db: this.db, tx })
      .select({ row: churchModule, timeZone: church.timezone })
      .from(churchModule)
      .innerJoin(church, eq(church.id, churchModule.churchId))
      .where(
        and(
          eq(churchModule.churchId, churchId),
          eq(churchModule.module, module),
        ),
      );
    if (!found) return null;
    return {
      churchId: ChurchId.from(found.row.churchId),
      module: found.row.module,
      timeZone: found.timeZone,
      record: toEntity(found.row),
    };
  }

  async saveDataDeleted({
    at,
    firstWarnedAt,
    lastWarnedAt,
    rows,
    correlationId,
    ...mark
  }: SaveModuleDataDeletedInput): Promise<boolean> {
    const deletedAt = toDate({ instant: at });
    const isWritten = await this.writeRetention({
      mark,
      values: { dataDeletedAt: deletedAt },
    });
    if (!isWritten) return false;
    // No actor: an empty actor on this action is the retention job (spec #1555).
    await getClient({ db: this.db, tx: mark.tx })
      .insert(identityAudit)
      .values({
        churchId: mark.churchId,
        actorId: null,
        action: 'module_data_deleted',
        details: {
          module: mark.module,
          changedAt: mark.offSince,
          firstWarnedAt,
          lastWarnedAt,
          rows,
        },
        correlationId,
        timestamp: deletedAt,
      });
    return true;
  }

  async saveRetentionWarningQueued({
    warning,
    deletionOn,
    at,
    ...mark
  }: SaveRetentionWarningQueuedInput): Promise<boolean> {
    const queuedAt = toDate({ instant: at });
    const offSince = toDate({ instant: mark.offSince });
    const {
      retentionFrom,
      retentionFirstQueuedAt,
      retentionFirstWarnedAt,
      retentionLastQueuedAt,
    } = churchModule;
    if (warning === 'first') {
      // Marks stored for an earlier time off start again.
      return this.writeRetention({
        mark,
        values: {
          ...NO_RETENTION_MARKS,
          retentionFrom: offSince,
          retentionDeletionOn: deletionOn,
          retentionFirstQueuedAt: queuedAt,
        },
        when: or(
          isNull(retentionFrom),
          ne(retentionFrom, offSince),
          isNull(retentionFirstQueuedAt),
        ),
      });
    }
    return this.writeRetention({
      mark,
      values: { retentionLastQueuedAt: queuedAt },
      when: and(
        eq(retentionFrom, offSince),
        isNotNull(retentionFirstWarnedAt),
        isNull(retentionLastQueuedAt),
      ),
    });
  }

  async saveRetentionWarningCounted({
    warning,
    queuedAt,
    at,
    ...mark
  }: SaveRetentionWarningCountedInput): Promise<void> {
    const offSince = toDate({ instant: mark.offSince });
    const queued = toDate({ instant: queuedAt });
    const warnedAt = toDate({ instant: at });
    const {
      retentionFrom,
      retentionFirstQueuedAt,
      retentionFirstWarnedAt,
      retentionLastQueuedAt,
      retentionLastWarnedAt,
    } = churchModule;
    const isFirst = warning === 'first';
    await this.writeRetention({
      mark,
      values: isFirst
        ? { retentionFirstWarnedAt: warnedAt }
        : { retentionLastWarnedAt: warnedAt },
      when: and(
        eq(retentionFrom, offSince),
        // Only this queue attempt: a dropped or requeued one counts for nothing.
        eq(isFirst ? retentionFirstQueuedAt : retentionLastQueuedAt, queued),
        isNull(isFirst ? retentionFirstWarnedAt : retentionLastWarnedAt),
      ),
    });
  }

  async saveRetentionWarningsDropped(
    mark: SaveRetentionMarkInput,
  ): Promise<void> {
    const offSince = toDate({ instant: mark.offSince });
    await this.writeRetention({
      mark,
      values: NO_RETENTION_MARKS,
      when: eq(churchModule.retentionFrom, offSince),
    });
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

  /**
   * Only on a Module still off since `offSince`: a turn-on moves `changed_at`,
   * so nothing is marked for a time off that ended.
   */
  private async writeRetention({
    mark: { churchId, module, offSince, tx },
    values,
    when,
  }: WriteRetentionInput): Promise<boolean> {
    const written = await getClient({ db: this.db, tx })
      .update(churchModule)
      .set(values)
      .where(
        and(
          eq(churchModule.churchId, churchId),
          eq(churchModule.module, module),
          eq(churchModule.isOn, false),
          eq(churchModule.changedAt, toDate({ instant: offSince })),
          when,
        ),
      )
      .returning({ module: churchModule.module });
    return written.length > 0;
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
