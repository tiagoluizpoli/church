import { describe, expect, it } from 'vitest';
import {
  NOTIFICATION_CATEGORY_OPTIONS,
  NOTIFICATION_KIND_OPTIONS,
  notificationCategoryOf,
  notificationKindCategories,
  notificationKindDataSchemas,
  notificationMinistryIdReaders,
  notificationMinistryIds,
} from '@/main/di/notification-kinds';
import type {
  NotificationKindCategories,
  NotificationMinistryIdReaders,
} from '@/main/di/notification-kinds.types';
import {
  BILLING_NOTIFICATION_CATEGORY_OPTIONS,
  billingNotificationKindDataSchemas,
  billingNotificationRequestDataSchemas,
} from '@/modules/billing/domain/billing-notification-kinds';
import {
  CORE_NOTIFICATION_CATEGORY_OPTIONS,
  coreNotificationKindDataSchemas,
} from '@/modules/core/domain/notification-kinds';
import {
  SCHEDULING_NOTIFICATION_CATEGORY_OPTIONS,
  schedulingNotificationKindDataSchemas,
} from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { notificationKindCases } from '@/tests/main/di/notification-kind-cases';

describe('notification kinds', () => {
  it('keeps the retained scheduling kinds and N2, and none of the dropped ones', () => {
    expect([...NOTIFICATION_KIND_OPTIONS].sort()).toEqual([
      'availability_opened',
      'availability_reminder',
      'bill_issued',
      'bill_overdue',
      'bill_reopened',
      'bill_waived',
      'billing_lock_applied',
      'billing_unlocked',
      'courtesy_ending',
      'cycle_ready_to_prepare',
      'debt_still_owed',
      'event_cancelled',
      'event_changed',
      'member_range_approaching',
      'member_range_crossed',
      'ministry_added',
      'ministry_invitation',
      'ministry_leader_level_changed',
      'ministry_removed',
      'module_data_deletion_soon',
      'module_data_deletion_week',
      'module_turned_off',
      'ownership_transfer_cancelled',
      'ownership_transfer_completed',
      'ownership_transfer_started',
      'payment_attempt_failed',
      'payment_confirmed',
      'payment_method_on_file',
      'payment_method_stopped',
      'pix_automatic_unavailable',
      'price_change',
      'schedule_published',
      'schedule_updated',
      'swap_request',
      'swap_request_answered',
      'swap_request_covered',
      'swap_request_placed',
      'terms_version',
      'trial_ending',
    ]);
    for (const dropped of [
      'assignment_added',
      'assignment_changed',
      'assignment_removed',
      'availability_conflict',
      'assignment_reminder',
    ]) {
      expect(NOTIFICATION_KIND_OPTIONS).not.toContain(dropped);
    }
  });
});

describe('the category and Ministries each inbox kind names', () => {
  it.each(
    Object.entries(notificationKindCases).map(([kind, kindCase]) => ({
      kind,
      ...kindCase,
    })),
  )('$kind is filed under $category and names $ministryIds', ({
    payload,
    category,
    ministryIds,
  }) => {
    expect(notificationCategoryOf({ kind: payload.kind })).toBe(category);
    expect(notificationMinistryIds({ payload })).toEqual(ministryIds);
  });
});

describe('inbox data stored before a field existed (owner decided in #1537)', () => {
  const offer = {
    ministryInvitationId: '51000000-0000-4000-8000-000000000001',
    ministryId: '22222222-2222-4222-8222-222222222222',
    ministryName: 'Kids',
  };
  const availability = {
    cycleId: '11111111-1111-4111-8111-111111111111',
    ministryId: '22222222-2222-4222-8222-222222222222',
    ministryName: 'Louvor',
    cycleName: 'Dezembro',
    cycleStartDate: '2026-12-01',
    cycleEndDate: '2026-12-31',
  };
  const cancelledShift = {
    eventTitle: 'Culto',
    roleName: 'Violão',
    sectorName: 'Palco',
    startsAt: '2026-12-13T13:30:00.000Z',
    endsAt: '2026-12-13T15:00:00.000Z',
  };

  it.each([
    ['an invitation without its offer facts', 'ministry_invitation', offer],
    [
      'an availability notice without its check',
      'availability_opened',
      availability,
    ],
    [
      'an Event cancellation whose Shift names no Ministry',
      'event_cancelled',
      {
        cycleId: '11111111-1111-4111-8111-111111111111',
        eventId: '33333333-3333-4333-8333-333333333333',
        eventTitle: 'Culto',
        start: '2026-12-13T13:00:00.000Z',
        churchTimezone: 'America/Sao_Paulo',
        shifts: [cancelledShift],
      },
    ],
  ] as const)('refuses %s', (_name, kind, data) => {
    expect(notificationKindDataSchemas[kind].safeParse(data).success).toBe(
      false,
    );
  });
});

describe('inbox data naming a Person who deleted their account (spec #1545)', () => {
  it('keeps an invitation whose sender deleted their account, unnamed', () => {
    const { data } = notificationKindCases.ministry_invitation.payload;
    const unnamed = { ...data, inviterName: null };

    const parsed = notificationKindDataSchemas.ministry_invitation.safeParse(
      JSON.parse(JSON.stringify(unnamed)),
    );

    expect(parsed.success).toBe(true);
    expect(parsed.data?.inviterName).toBeNull();
  });
});

describe('category and Ministry ids on every inbox kind (type-checked)', () => {
  it('refuses a kind left without a category', () => {
    const { event_cancelled: _cancelled, ...withoutCancelled } =
      notificationKindCategories;
    // @ts-expect-error: every inbox kind needs its category.
    const categories: NotificationKindCategories = withoutCancelled;

    expect(Object.keys(categories)).toHaveLength(
      NOTIFICATION_KIND_OPTIONS.length - 1,
    );
  });

  it('refuses a kind left without a Ministry id reader', () => {
    const { swap_request: _swapRequest, ...withoutSwapRequest } =
      notificationMinistryIdReaders;
    // @ts-expect-error: every inbox kind needs its Ministry id reader.
    const readers: NotificationMinistryIdReaders = withoutSwapRequest;

    expect(Object.keys(readers)).toHaveLength(
      NOTIFICATION_KIND_OPTIONS.length - 1,
    );
  });
});

describe('the API order the composition root writes out', () => {
  const coreKinds = Object.keys(coreNotificationKindDataSchemas);
  const schedulingKinds = Object.keys(schedulingNotificationKindDataSchemas);
  const billingKinds = Object.keys(billingNotificationKindDataSchemas);

  it('lists every registered inbox kind once', () => {
    expect([...NOTIFICATION_KIND_OPTIONS].sort()).toEqual(
      [...coreKinds, ...schedulingKinds, ...billingKinds].sort(),
    );
  });

  it('publishes the Ministry invitation, Scheduling 11, Core other three, the Ownership Transfer three, then Billing twenty', () => {
    const [invitation, ...rest] = NOTIFICATION_KIND_OPTIONS;

    expect(invitation).toBe('ministry_invitation');
    expect(rest.slice(0, 11).sort()).toEqual([...schedulingKinds].sort());
    expect(rest.slice(11)).toEqual([
      'ministry_added',
      'ministry_removed',
      'ministry_leader_level_changed',
      'ownership_transfer_started',
      'ownership_transfer_completed',
      'ownership_transfer_cancelled',
      'trial_ending',
      'module_turned_off',
      'member_range_approaching',
      'member_range_crossed',
      'price_change',
      'terms_version',
      'module_data_deletion_soon',
      'module_data_deletion_week',
      'bill_issued',
      'payment_confirmed',
      'payment_attempt_failed',
      'pix_automatic_unavailable',
      'payment_method_stopped',
      'payment_method_on_file',
      'bill_overdue',
      'bill_reopened',
      'debt_still_owed',
      'billing_lock_applied',
      'billing_unlocked',
      'courtesy_ending',
      'bill_waived',
    ]);
  });

  it('files the seven category names in the API order, every Module one listed', () => {
    expect(NOTIFICATION_CATEGORY_OPTIONS).toEqual([
      'schedules',
      'availability',
      'swaps',
      'ministries',
      'events',
      'church',
      'billing',
    ]);
    expect([...NOTIFICATION_CATEGORY_OPTIONS].sort()).toEqual(
      [
        ...CORE_NOTIFICATION_CATEGORY_OPTIONS,
        ...SCHEDULING_NOTIFICATION_CATEGORY_OPTIONS,
        ...BILLING_NOTIFICATION_CATEGORY_OPTIONS,
      ].sort(),
    );
  });
});

describe('the turn-off bell as queued (spec #1550, section 8)', () => {
  const queued = {
    module: 'scheduling',
    appliedAt: '2027-01-01T03:00:00.000Z',
    churchTimezone: 'America/Sao_Paulo',
    churchLogoUrl: null,
    churchAccent: null,
  };
  const schema = billingNotificationRequestDataSchemas.module_turned_off;

  it('carries the amount for the Owner and Finance, even when no price is in effect', () => {
    for (const priceReais of [69, null]) {
      expect(
        schema.safeParse({ ...queued, audience: 'billing', priceReais })
          .success,
      ).toBe(true);
    }
  });

  it('refuses the Owner and Finance’s copy without the amount, and an Admin’s with one', () => {
    expect(schema.safeParse({ ...queued, audience: 'billing' }).success).toBe(
      false,
    );
    for (const priceReais of [69, null]) {
      expect(
        schema.safeParse({ ...queued, audience: 'manager', priceReais })
          .success,
      ).toBe(false);
    }
  });
});

describe('the automatic turn-off and the Lock as queued (spec #1552)', () => {
  const queued = {
    module: 'scheduling',
    appliedAt: '2027-02-01T04:30:00.000Z',
    churchTimezone: 'America/Sao_Paulo',
    churchLogoUrl: null,
    churchAccent: null,
  };

  it('keeps an automatic turn-off’s reason, and leaves a requested one without', () => {
    const schema = billingNotificationRequestDataSchemas.module_turned_off;
    const automatic = { ...queued, audience: 'manager', reason: 'automatic' };

    expect(schema.parse(automatic)).toMatchObject({ reason: 'automatic' });
    expect(schema.parse({ ...queued, audience: 'manager' })).not.toHaveProperty(
      'reason',
    );
    expect(
      schema.safeParse({ ...queued, audience: 'manager', reason: 'requested' })
        .success,
    ).toBe(false);
  });

  it('refuses a Lock bell for nobody in particular', () => {
    const schema = billingNotificationRequestDataSchemas.billing_lock_applied;
    const lock = {
      lockedAt: '2027-01-25T03:00:00.000Z',
      churchTimezone: 'America/Sao_Paulo',
      churchLogoUrl: null,
      churchAccent: null,
    };

    expect(schema.safeParse({ ...lock, audience: 'billing' }).success).toBe(
      true,
    );
    expect(schema.safeParse(lock).success).toBe(false);
  });
});
