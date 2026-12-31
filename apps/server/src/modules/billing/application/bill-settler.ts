import { now } from '@lunalabs/time';
import type {
  BillSettlerDependencies,
  IBillSettler,
  SettleInput,
  SettleOutcome,
} from '../domain/contracts/application/bill-settler';

/**
 * Unlocks a Church once none of its Bills is overdue (spec #1552, section 7):
 * every overdue Bill must be paid, and a Bill issued but not yet overdue
 * doesn't hold it. Under the Church's lock, in the caller's transaction, so
 * the unlock commits with the Bill's change or not at all. Unlocking clears a
 * waiting Lock and a waiting automatic turn-off too, never waits for a running
 * block, and tells the Owner and Finance only when a Lock had applied.
 */
export class BillSettler implements IBillSettler {
  private readonly churchAccessRepository: BillSettlerDependencies['churchAccessRepository'];
  private readonly billingStanding: BillSettlerDependencies['billingStanding'];
  private readonly moduleLockCommands: BillSettlerDependencies['moduleLockCommands'];
  private readonly billingAudienceRepository: BillSettlerDependencies['billingAudienceRepository'];
  private readonly notifications: BillSettlerDependencies['notifications'];

  constructor({
    churchAccessRepository,
    billingStanding,
    moduleLockCommands,
    billingAudienceRepository,
    notifications,
  }: BillSettlerDependencies) {
    this.churchAccessRepository = churchAccessRepository;
    this.billingStanding = billingStanding;
    this.moduleLockCommands = moduleLockCommands;
    this.billingAudienceRepository = billingAudienceRepository;
    this.notifications = notifications;
  }

  async settle({ churchId, tx }: SettleInput): Promise<SettleOutcome> {
    await this.churchAccessRepository.lockChurch({ churchId, tx });
    const at = now();
    if (await this.billingStanding.hasOverdueBill({ churchId, at, tx })) {
      return { kind: 'overdue' };
    }
    // With nothing to clear, Core writes nothing and answers no Lock had applied.
    const { hadLock } = await this.moduleLockCommands.unlock({
      churchId,
      at,
      tx,
    });
    if (!hadLock) return { kind: 'nothing-locked' };
    const billingContacts =
      await this.billingAudienceRepository.listBillingContacts({
        churchId,
        tx,
      });
    // A Waiver unlocks too: the words never say a payment was confirmed.
    await this.notifications.enqueue({
      tx,
      kind: 'billing_unlocked',
      to: billingContacts.map((userId) => ({ userId, churchId })),
      data: { unlockedAt: at },
    });
    return { kind: 'unlocked' };
  }
}
