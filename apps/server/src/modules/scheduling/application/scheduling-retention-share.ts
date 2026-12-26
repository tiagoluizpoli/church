import type { SchedulingRetentionShareDependencies } from '../domain/contracts/application/scheduling-retention-share';
import type { SchedulingRetentionRepository } from '../domain/contracts/infrastructure/scheduling-retention.repository';
import { SCHEDULING_MODULE } from '../domain/scheduling-module';
import { schedulingNotificationKindDataSchemas } from '../domain/scheduling-notification-kinds';
import type {
  DeleteModuleDataInput,
  IModuleRetentionDeletionShare,
  RetentionShareChurchInput,
} from '@/modules/core/domain/contracts/application/module-retention-share';
import type { ModuleDataDeletionRows } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';

/** Every inbox kind Scheduling owns: its old Notifications go with its data (R2). */
const SCHEDULING_KINDS = Object.keys(schedulingNotificationKindDataSchemas);

/**
 * Volunteer Scheduling's share of the retention deletion (spec #1555,
 * decisions 4 and 5): its Schedule locks, then its tables emptied for the
 * Church but the shells an Open Cycle needs, then its Notifications and their
 * outbox rows. The retention job is its only caller.
 */
export class SchedulingRetentionShare implements IModuleRetentionDeletionShare {
  readonly module = SCHEDULING_MODULE;
  private readonly repository: SchedulingRetentionRepository;
  private readonly outboxRepository: SchedulingRetentionShareDependencies['outboxRepository'];

  constructor({
    repository,
    outboxRepository,
  }: SchedulingRetentionShareDependencies) {
    this.repository = repository;
    this.outboxRepository = outboxRepository;
  }

  /** Before the first delete: an acceptance that read the asks can't write a check after. */
  async lock({ churchId, tx }: RetentionShareChurchInput): Promise<void> {
    await this.repository.lockSchedules({ churchId, tx });
  }

  async delete({
    churchId,
    at,
    tx,
  }: DeleteModuleDataInput): Promise<ModuleDataDeletionRows> {
    const rows = await this.repository.deleteChurchData({ churchId, at, tx });
    const deleted = await this.outboxRepository.deleteNotificationsOfKinds({
      scopeId: churchId,
      kinds: SCHEDULING_KINDS,
      tx,
    });
    return Object.fromEntries([
      ...Object.entries(rows),
      ['outbox_message', deleted.outboxMessages],
      ['notification', deleted.notifications],
    ]);
  }

  async count({
    churchId,
    at,
    tx,
  }: DeleteModuleDataInput): Promise<ModuleDataDeletionRows> {
    const rows = await this.repository.countChurchData({ churchId, at, tx });
    const counted = await this.outboxRepository.countNotificationsOfKinds({
      scopeId: churchId,
      kinds: SCHEDULING_KINDS,
      tx,
    });
    return Object.fromEntries([
      ...Object.entries(rows),
      ['outbox_message', counted.outboxMessages],
      ['notification', counted.notifications],
    ]);
  }
}
