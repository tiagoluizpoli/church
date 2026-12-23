import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IBillingStanding } from '@/modules/billing/domain/contracts/application/billing-standing';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ModuleLockCommands } from '@/modules/core/domain/contracts/application/church-module-manager';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface SettleInput {
  churchId: ChurchId;
  /**
   * The transaction that changed the Bill. Take the Church's lock before any
   * Bill's: settle takes it here, and an order the other way round deadlocks.
   */
  tx: TransactionContext;
}

/** What settling did: `unlocked` only when a Lock had applied. */
export type SettleOutcome =
  | { kind: 'overdue' }
  | { kind: 'unlocked' }
  | { kind: 'nothing-locked' };

/**
 * The settle step (spec #1552, section 7): the one path that unlocks a
 * Church. Called after every change to a Bill's state: a payment applied, a
 * Billing Profile saved, and B6's Waiver.
 */
export interface IBillSettler {
  /** If no Bill of the Church is overdue, unlocks it; safe to call twice. */
  settle(input: SettleInput): Promise<SettleOutcome>;
}

export interface BillSettlerDependencies {
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  /** The overdue rule and clock the Grace Period job reads. */
  billingStanding: Pick<IBillingStanding, 'hasOverdueBill'>;
  moduleLockCommands: Pick<ModuleLockCommands, 'unlock'>;
  billingAudienceRepository: Pick<
    BillingAudienceRepository,
    'listBillingContacts'
  >;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
}
