import { appConfig } from '@church/app-config';
import { describe, expect, it, vi } from 'vitest';
import { buildNotificationKinds } from '@/main/di/build-notification-kinds';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';

const CHURCH = ChurchId.from('00000000-0000-4000-8000-000000000001');
const FINANCE = UserId.from('fin');
/** Still a member, no longer holding Finance. */
const FORMER = UserId.from('former');

interface Asked {
  churchId: ChurchId;
  userId: UserId;
  question: { permission: string; record: { churchId: ChurchId } };
}

const decidePermission = vi.fn(
  async ({ churchId, userId, question }: Asked) => {
    const seesBills =
      userId === FINANCE &&
      question.permission === 'billing:bills.view' &&
      question.record.churchId === churchId;
    return seesBills
      ? { allowed: true }
      : { allowed: false, reason: 'missing-permission' };
  },
);

const hasOverdueBill = vi.fn(async () => true);

const kinds = buildNotificationKinds({
  config: appConfig,
  webBaseUrl: 'https://app.test',
  // No paid Module is on: the answer must not depend on one.
  churchModuleRepository: { listOn: vi.fn(async () => []) },
  authorityManager: { decidePermission },
  billingStanding: { hasOverdueBill },
} as never);

const isWanted = (kind: string, userId: UserId) =>
  kinds
    .notificationKind({ kind })
    ?.isStillWanted?.({ to: { churchId: CHURCH, userId } });

describe("a Billing notice's answer to whether it is still wanted", () => {
  it.each([
    'bill_issued',
    'payment_confirmed',
    'payment_attempt_failed',
    'pix_automatic_unavailable',
    'payment_method_stopped',
    'trial_ending',
    'price_change',
    'member_range_approaching',
    'member_range_crossed',
    'billing_unlocked',
  ])('%s: only while the recipient may see the bills', async (kind) => {
    expect(await isWanted(kind, FINANCE)).toBe(true);
    expect(await isWanted(kind, FORMER)).toBe(false);
  });

  it.each([
    'bill_overdue',
    'bill_reopened',
    'debt_still_owed',
  ])('%s: only while the Church is late too (#1912)', async (kind) => {
    expect(await isWanted(kind, FINANCE)).toBe(true);
    expect(await isWanted(kind, FORMER)).toBe(false);

    // Paid meanwhile, or billing went off.
    hasOverdueBill.mockResolvedValueOnce(false);
    expect(await isWanted(kind, FINANCE)).toBe(false);
  });

  // The Lock and turn-off bells answer with their facts instead: they also reach managers.
  it.each([
    'terms_version',
    'payment_method_on_file',
  ])('%s, sent to the Owner alone: never asked', (kind) => {
    const handler = kinds.notificationKind({ kind });
    expect(handler).toBeDefined();
    expect(handler?.isStillWanted).toBeUndefined();
  });
});
