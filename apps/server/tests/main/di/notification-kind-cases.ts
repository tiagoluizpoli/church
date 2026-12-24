import { parseCalendarDay, parseInstant } from '@lunalabs/time';
import type {
  NotificationCategory,
  NotificationKind,
} from '@/main/di/notification-kinds.types';
import type { NotificationPayload } from '@/modules/core/domain/notification-kinds';

/** One inbox row of a kind, with the category and Ministry ids it should carry. */
export interface NotificationKindCase {
  payload: NotificationPayload;
  category: NotificationCategory;
  ministryIds: string[];
}

export const WORSHIP_ID = '5a000000-0000-4000-8000-000000000001';
export const KIDS_ID = '5a000000-0000-4000-8000-000000000002';
export const MEDIA_ID = '5a000000-0000-4000-8000-000000000003';

const CYCLE_ID = '5c000000-0000-4000-8000-000000000001';
const EVENT_ID = '5e000000-0000-4000-8000-000000000001';
const TIMEZONE = 'America/Sao_Paulo';
const BILL_ID = 'b1791000-0000-4000-8000-000000000001';

const shift = {
  eventTitle: 'Culto',
  roleName: 'Violão',
  sectorName: 'Palco',
  startsAt: parseInstant({ value: '2026-12-13T13:30:00.000Z' }),
  endsAt: parseInstant({ value: '2026-12-13T15:00:00.000Z' }),
};

const ownershipTransfer = {
  ownershipTransferId: '5f000000-0000-4000-8000-000000000001',
  audience: 'requester',
  requesterName: 'Olga',
  receiverName: 'Pat',
  receiverMemberId: 'member-pat',
  effectiveAt: parseInstant({ value: '2026-12-14T12:00:00.000Z' }),
  churchTimezone: TIMEZONE,
};

const availability = {
  checkId: '5d000000-0000-4000-8000-000000000001',
  cycleId: CYCLE_ID,
  ministryId: WORSHIP_ID,
  ministryName: 'Louvor',
  cycleName: 'Dezembro',
  cycleStartDate: parseCalendarDay({ value: '2026-12-01' }),
  cycleEndDate: parseCalendarDay({ value: '2026-12-31' }),
};

/**
 * One case per inbox kind, as the inbox stores it: exhaustive over kinds, so a
 * new kind cannot be added without saying what it is filed under.
 */
export const notificationKindCases: Record<
  NotificationKind,
  NotificationKindCase
> = {
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_published: {
    payload: {
      kind: 'schedule_published',
      data: {
        cycleId: CYCLE_ID,
        cycleName: 'Dezembro',
        ministryId: WORSHIP_ID,
        ministryName: 'Louvor',
        churchTimezone: TIMEZONE,
        shifts: [shift],
      },
    },
    category: 'schedules',
    ministryIds: [WORSHIP_ID],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  schedule_updated: {
    payload: {
      kind: 'schedule_updated',
      data: {
        cycleId: CYCLE_ID,
        cycleName: 'Dezembro',
        ministryId: KIDS_ID,
        ministryName: 'Kids',
        churchTimezone: TIMEZONE,
        changes: [{ kind: 'added', assignment: shift }],
      },
    },
    category: 'schedules',
    ministryIds: [KIDS_ID],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_covered: {
    payload: {
      kind: 'swap_request_covered',
      data: {
        swapRequestId: '5f000000-0000-4000-8000-000000000001',
        ministryId: WORSHIP_ID,
        ministryName: 'Louvor',
        leaderName: 'Lídia',
        churchTimezone: TIMEZONE,
        shift,
      },
    },
    category: 'schedules',
    ministryIds: [WORSHIP_ID],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_placed: {
    payload: {
      kind: 'swap_request_placed',
      data: {
        assignmentId: '5b000000-0000-4000-8000-000000000001',
        ministryId: MEDIA_ID,
        ministryName: 'Mídia',
        churchTimezone: TIMEZONE,
        shift,
      },
    },
    category: 'schedules',
    ministryIds: [MEDIA_ID],
  },
  // A Cycle ready names every Ministry the recipient leads in it.
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  cycle_ready_to_prepare: {
    payload: {
      kind: 'cycle_ready_to_prepare',
      data: {
        cycleId: CYCLE_ID,
        cycleName: 'Dezembro',
        cycleStartDate: parseCalendarDay({ value: '2026-12-01' }),
        cycleEndDate: parseCalendarDay({ value: '2026-12-31' }),
        eventCount: 4,
        ministries: [
          { id: KIDS_ID, name: 'Kids' },
          { id: WORSHIP_ID, name: 'Louvor' },
        ],
      },
    },
    category: 'schedules',
    ministryIds: [KIDS_ID, WORSHIP_ID],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_opened: {
    payload: { kind: 'availability_opened', data: availability },
    category: 'availability',
    ministryIds: [WORSHIP_ID],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  availability_reminder: {
    payload: {
      kind: 'availability_reminder',
      data: { ...availability, ministryId: KIDS_ID, ministryName: 'Kids' },
    },
    category: 'availability',
    ministryIds: [KIDS_ID],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request: {
    payload: {
      kind: 'swap_request',
      data: {
        swapRequestId: '5f000000-0000-4000-8000-000000000002',
        cycleId: CYCLE_ID,
        ministryId: WORSHIP_ID,
        ministryName: 'Louvor',
        churchTimezone: TIMEZONE,
        volunteerName: 'Ana',
        shift,
      },
    },
    category: 'swaps',
    ministryIds: [WORSHIP_ID],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  swap_request_answered: {
    payload: {
      kind: 'swap_request_answered',
      data: {
        assignmentId: '5b000000-0000-4000-8000-000000000002',
        ministryId: MEDIA_ID,
        ministryName: 'Mídia',
        leaderName: 'Lídia',
        churchTimezone: TIMEZONE,
        shift,
        reply: 'Conto com você',
      },
    },
    category: 'swaps',
    ministryIds: [MEDIA_ID],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_invitation: {
    payload: {
      kind: 'ministry_invitation',
      data: {
        ministryInvitationId: '51000000-0000-4000-8000-000000000001',
        ministryId: KIDS_ID,
        ministryName: 'Kids',
        churchName: 'Igreja Graça',
        churchLogoUrl: null,
        churchAccent: null,
        churchTimezone: TIMEZONE,
        inviterName: 'Lídia',
        ministryAccessLevel: 'volunteer',
        roleNames: ['Recepção'],
        expiresAt: parseInstant({ value: '2026-12-20T13:00:00.000Z' }),
      },
    },
    category: 'ministries',
    ministryIds: [KIDS_ID],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_added: {
    payload: {
      kind: 'ministry_added',
      data: {
        membershipId: '52000000-0000-4000-8000-000000000001',
        ministryId: WORSHIP_ID,
        ministryName: 'Louvor',
        actorName: 'Lídia',
        ministryAccessLevel: 'volunteer',
        roleNames: ['Violão'],
        openChecks: [
          {
            cycleId: CYCLE_ID,
            cycleName: 'Dezembro',
            checkId: '5d000000-0000-4000-8000-000000000002',
          },
        ],
        publishedSchedules: [{ cycleId: CYCLE_ID, cycleName: 'Dezembro' }],
      },
    },
    category: 'ministries',
    ministryIds: [WORSHIP_ID],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_removed: {
    payload: {
      kind: 'ministry_removed',
      data: {
        membershipId: '52000000-0000-4000-8000-000000000002',
        ministryId: MEDIA_ID,
        ministryName: 'Mídia',
        actorName: 'Lídia',
        message: 'Obrigada por tudo',
      },
    },
    category: 'ministries',
    ministryIds: [MEDIA_ID],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ministry_leader_level_changed: {
    payload: {
      kind: 'ministry_leader_level_changed',
      data: {
        membershipId: '52000000-0000-4000-8000-000000000003',
        ministryId: KIDS_ID,
        ministryName: 'Kids',
        ministryAccessLevel: 'leader',
      },
    },
    category: 'ministries',
    ministryIds: [KIDS_ID],
  },
  // An Event changed names every Ministry of the recipient it affects.
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_changed: {
    payload: {
      kind: 'event_changed',
      data: {
        cycleId: CYCLE_ID,
        cycleName: 'Dezembro',
        eventId: EVENT_ID,
        eventTitle: 'Culto',
        adminName: 'Admin',
        churchTimezone: TIMEZONE,
        ministries: [
          { id: MEDIA_ID, name: 'Mídia' },
          { id: KIDS_ID, name: 'Kids' },
          { id: WORSHIP_ID, name: 'Louvor' },
        ],
        change: {
          kind: 'add',
          start: parseInstant({ value: '2026-12-13T13:00:00.000Z' }),
          end: parseInstant({ value: '2026-12-13T15:00:00.000Z' }),
        },
      },
    },
    category: 'events',
    ministryIds: [MEDIA_ID, KIDS_ID, WORSHIP_ID],
  },
  // Each cancelled Shift names its Ministry once, in the order they come.
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  event_cancelled: {
    payload: {
      kind: 'event_cancelled',
      data: {
        cycleId: CYCLE_ID,
        eventId: EVENT_ID,
        eventTitle: 'Culto',
        start: parseInstant({ value: '2026-12-13T13:00:00.000Z' }),
        churchTimezone: TIMEZONE,
        shifts: [
          { ...shift, ministryId: WORSHIP_ID, ministryName: 'Louvor' },
          { ...shift, ministryId: MEDIA_ID, ministryName: 'Mídia' },
          { ...shift, ministryId: WORSHIP_ID, ministryName: 'Louvor' },
        ],
      },
    },
    category: 'events',
    ministryIds: [WORSHIP_ID, MEDIA_ID],
  },
  // A Church notice names no Ministry, so no Ministry filter shows it (#1544).
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ownership_transfer_started: {
    payload: { kind: 'ownership_transfer_started', data: ownershipTransfer },
    category: 'church',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ownership_transfer_completed: {
    payload: { kind: 'ownership_transfer_completed', data: ownershipTransfer },
    category: 'church',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  ownership_transfer_cancelled: {
    payload: {
      kind: 'ownership_transfer_cancelled',
      data: { ...ownershipTransfer, cancelReason: 'receiver_left' },
    },
    category: 'church',
    ministryIds: [],
  },
  // A billing notice names no Ministry either (spec #1550).
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  trial_ending: {
    payload: {
      kind: 'trial_ending',
      data: {
        module: 'scheduling',
        lastDay: parseCalendarDay({ value: '2026-11-30' }),
        daysBefore: 7,
        priceReais: 69,
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_turned_off: {
    payload: {
      kind: 'module_turned_off',
      data: {
        module: 'scheduling',
        appliedAt: parseInstant({ value: '2027-01-01T03:00:00.000Z' }),
        churchTimezone: TIMEZONE,
        audience: 'manager',
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_approaching: {
    payload: {
      kind: 'member_range_approaching',
      data: {
        memberCount: 135,
        nextRange: { from: 151, upTo: 500 },
        modules: [{ module: 'scheduling', priceReais: 99 }],
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  member_range_crossed: {
    payload: {
      kind: 'member_range_crossed',
      data: {
        memberCount: 151,
        memberRange: { from: 151, upTo: 500 },
        previousRange: { from: 0, upTo: 150 },
        modules: [
          { module: 'scheduling', priceReais: 99, previousPriceReais: 50 },
        ],
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  price_change: {
    payload: {
      kind: 'price_change',
      data: {
        module: 'scheduling',
        memberRange: { from: 0, upTo: 150 },
        priceReais: 59,
        previousPriceReais: 50,
        firstBillOn: parseCalendarDay({ value: '2027-02-01' }),
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  terms_version: {
    payload: {
      kind: 'terms_version',
      data: {
        version: '2',
        effectiveFrom: parseInstant({ value: '2027-01-20T03:00:00.000Z' }),
        churchTimezone: TIMEZONE,
        moment: 'announced',
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_soon: {
    payload: {
      kind: 'module_data_deletion_soon',
      data: {
        module: 'scheduling',
        offSince: parseInstant({ value: '2027-01-20T03:00:00.000Z' }),
        queuedAt: parseInstant({ value: '2028-01-02T03:00:00.000Z' }),
        deletionOn: parseCalendarDay({ value: '2028-02-01' }),
        hasOverdueBill: false,
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_issued: {
    payload: {
      kind: 'bill_issued',
      data: {
        billId: BILL_ID,
        month: parseCalendarDay({ value: '2027-04-01' }),
        amountCentavos: 9900,
        dueOn: parseCalendarDay({ value: '2027-04-10' }),
        link: 'ready',
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  module_data_deletion_week: {
    payload: {
      kind: 'module_data_deletion_week',
      data: {
        module: 'scheduling',
        offSince: parseInstant({ value: '2027-01-20T03:00:00.000Z' }),
        queuedAt: parseInstant({ value: '2028-01-25T03:00:00.000Z' }),
        deletionOn: parseCalendarDay({ value: '2028-02-01' }),
        hasOverdueBill: false,
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_confirmed: {
    payload: {
      kind: 'payment_confirmed',
      data: {
        billId: BILL_ID,
        month: parseCalendarDay({ value: '2027-04-01' }),
        amountCentavos: 9900,
        paidOn: parseCalendarDay({ value: '2027-04-05' }),
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_attempt_failed: {
    payload: {
      kind: 'payment_attempt_failed',
      data: {
        billId: BILL_ID,
        amountCentavos: 9900,
        attemptedOn: parseCalendarDay({ value: '2027-04-10' }),
        nextAttemptOn: parseCalendarDay({ value: '2027-04-13' }),
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  pix_automatic_unavailable: {
    payload: {
      kind: 'pix_automatic_unavailable',
      data: { dueOn: parseCalendarDay({ value: '2027-05-10' }) },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_stopped: {
    payload: {
      kind: 'payment_method_stopped',
      data: { method: 'pix-automatic', reason: 'revoked' },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  payment_method_on_file: {
    payload: {
      kind: 'payment_method_on_file',
      data: { method: 'pix-automatic' },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_overdue: {
    payload: {
      kind: 'bill_overdue',
      data: {
        billId: BILL_ID,
        month: parseCalendarDay({ value: '2027-01-01' }),
        amountCentavos: 9900,
        nothingToLock: false,
        hasPayer: true,
        dueOn: parseCalendarDay({ value: '2027-01-10' }),
        stage: 'last',
        lockOn: parseCalendarDay({ value: '2027-01-25' }),
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_reopened: {
    payload: {
      kind: 'bill_reopened',
      data: {
        billId: BILL_ID,
        month: parseCalendarDay({ value: '2027-01-01' }),
        amountCentavos: 9900,
        nothingToLock: false,
        hasPayer: true,
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  debt_still_owed: {
    payload: {
      kind: 'debt_still_owed',
      data: {
        month: parseCalendarDay({ value: '2027-03-01' }),
        amountCentavos: 9900,
        hasPayer: true,
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_lock_applied: {
    payload: {
      kind: 'billing_lock_applied',
      data: {
        audience: 'manager',
        lockedAt: parseInstant({ value: '2027-01-25T03:00:00.000Z' }),
        churchTimezone: TIMEZONE,
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  billing_unlocked: {
    payload: {
      kind: 'billing_unlocked',
      data: {
        unlockedAt: parseInstant({ value: '2027-01-26T13:00:00.000Z' }),
      },
    },
    category: 'billing',
    ministryIds: [],
  }, // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  courtesy_ending: {
    payload: {
      kind: 'courtesy_ending',
      data: {
        until: parseCalendarDay({ value: '2027-06-30' }),
        firstBillOn: parseCalendarDay({ value: '2027-07-01' }),
        modules: [{ module: 'scheduling', priceReais: 99 }],
        hasBillingProfile: true,
      },
    },
    category: 'billing',
    ministryIds: [],
  },
  // biome-ignore lint/style/useNamingConvention: the persisted kind value is snake_case
  bill_waived: {
    payload: {
      kind: 'bill_waived',
      data: {
        billId: 'b111c0de-0000-4000-8000-0000000000a1',
        month: parseCalendarDay({ value: '2027-03-01' }),
        amountCentavos: 9900,
      },
    },
    category: 'billing',
    ministryIds: [],
  },
};
