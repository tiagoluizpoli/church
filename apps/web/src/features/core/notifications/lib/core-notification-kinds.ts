import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { Church, Users } from 'lucide-react';
import type {
  CoreNotificationKind,
  MinistryAddedData,
  MinistryAddedItem,
  MinistryInvitationData,
  OwnershipTransferCancelledData,
  OwnershipTransferData,
} from '@/features/core/notifications/lib/core-notification-kinds.types';
import type {
  NotificationCategoryDisplay,
  NotificationDetailLine,
  NotificationKinds,
  NotificationLink,
  NotificationNavigationTarget,
  NotificationWords,
} from '@/shared/components/notification-catalog.types';
import { formatInstantOf } from '@/shared/utils/church-time';

/** Core's one notice category: Ministries and their invitations. */
export const coreNotificationCategory: NotificationCategoryDisplay = {
  label: () => m.notification_category_ministries(),
  Icon: Users,
  tone: 'serve',
};

/** The Church itself: who is its Responsável (Ownership Transfer, #1544). */
export const coreChurchNotificationCategory: NotificationCategoryDisplay = {
  label: () => m.notification_category_church(),
  Icon: Church,
  tone: 'church',
};

const plain = (text: string): NotificationDetailLine => ({ text });

const ministryPage = (ministryId: string): NotificationNavigationTarget => ({
  to: '/app/ministries/$ministryId',
  params: { ministryId },
});

/** Core's notice kinds: their words, the invitation's verb and where each opens. */
export const coreNotificationKinds: NotificationKinds<CoreNotificationKind> = {
  // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
  ministry_invitation: {
    words: ({ data }) => ministryInvitationWords(data),
    action: () => m.notification_action_accept(),
    destination: ({ data }) => ({
      to: '/app/invitations/ministry/$invitationId',
      params: { invitationId: data.ministryInvitationId },
    }),
  },
  // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
  ministry_added: {
    words: (item) => ({
      title: m.notification_ministry_added_title({
        ministryName: item.data.ministryName,
      }),
      summary: ministryAddedLine(item.data),
      details: ministryAddedLinks(item).map(({ label }) => plain(label)),
    }),
    destination: () => ({ to: '/app' }),
    links: ministryAddedLinks,
  },
  // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
  ministry_removed: {
    words: ({ data }) => ({
      title: m.notification_ministry_removed_title({
        ministryName: data.ministryName,
      }),
      summary: m.notification_ministry_removed_body({
        actorName: data.actorName,
      }),
      details: [],
      ...(data.message
        ? {
            message: m.notification_ministry_removed_message({
              message: data.message,
            }),
          }
        : {}),
    }),
    destination: () => ({ to: '/app' }),
  },
  // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
  ministry_leader_level_changed: {
    words({ data }) {
      const names = { ministryName: data.ministryName };
      const leader = data.ministryAccessLevel === 'leader';
      // What the notice stored, never the Church's state now.
      const leaderBody = data.peopleOnly
        ? m.notification_ministry_leader_level_leader_body_scheduling_off
        : m.notification_ministry_leader_level_leader_body;
      return {
        title: leader
          ? m.notification_ministry_leader_level_leader_title(names)
          : m.notification_ministry_leader_level_volunteer_title(names),
        summary: leader
          ? leaderBody()
          : m.notification_ministry_leader_level_volunteer_body(),
        details: leader
          ? [plain(m.notification_ministry_leader_level_open_ministry())]
          : [],
      };
    },
    destination: ({ data }) =>
      data.ministryAccessLevel === 'leader'
        ? ministryPage(data.ministryId)
        : { to: '/app' },
    links: ({ data }) =>
      data.ministryAccessLevel === 'leader'
        ? [
            {
              label: m.notification_ministry_leader_level_open_ministry(),
              target: ministryPage(data.ministryId),
            },
          ]
        : [],
  },
  // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
  ownership_transfer_started: {
    words({ data }) {
      const { receiverName, requesterName } = data;
      const effectiveAt = effectiveAtOf(data);
      return data.audience === 'requester'
        ? {
            title: m.notification_ownership_started_requester_title({
              receiverName,
            }),
            summary: m.notification_ownership_started_requester_body({
              effectiveAt,
            }),
            details: [],
          }
        : {
            title: m.notification_ownership_started_receiver_title({
              effectiveAt,
            }),
            summary: m.notification_ownership_started_receiver_body({
              requesterName,
            }),
            details: [],
          };
    },
    // The receiver, a plain Member until it takes effect, can't open a person page.
    destination: ({ data }) =>
      data.audience === 'requester' ? receiverAccess(data) : null,
  },
  // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
  ownership_transfer_completed: {
    words({ data }) {
      const { receiverName, requesterName } = data;
      return data.audience === 'requester'
        ? {
            title: m.notification_ownership_completed_requester_title({
              receiverName,
            }),
            summary: m.notification_ownership_completed_requester_body(),
            details: [],
          }
        : {
            title: m.notification_ownership_completed_receiver_title(),
            summary: m.notification_ownership_completed_receiver_body({
              requesterName,
            }),
            details: [],
          };
    },
    // Both reach the receiver's Acesso tab: the receiver's own, now the Owner's.
    destination: ({ data }) => receiverAccess(data),
  },
  // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
  ownership_transfer_cancelled: {
    words: ({ data }) => ({
      title:
        data.audience === 'requester'
          ? m.notification_ownership_cancelled_requester_title({
              receiverName: data.receiverName,
            })
          : m.notification_ownership_cancelled_receiver_title(),
      summary: cancelledLine(data),
      details: [],
    }),
    destination: ({ data }) =>
      data.audience === 'requester' ? receiverAccess(data) : null,
  },
};

/** When it takes effect, in the Church's time. */
function effectiveAtOf({
  effectiveAt,
  churchTimezone,
}: OwnershipTransferData): string {
  return formatInstantOf({ value: effectiveAt, timeZone: churchTimezone });
}

/** The receiver's Acesso tab; nothing once they are no longer a Church Member. */
function receiverAccess({
  receiverMemberId,
}: OwnershipTransferData): NotificationNavigationTarget | null {
  return receiverMemberId
    ? {
        to: '/app/people/$memberId/access',
        params: { memberId: receiverMemberId },
      }
    : null;
}

/**
 * Why it was cancelled, and by whom, as its reader would say it: one short line, as the title
 * already says it was cancelled (the email keeps the longer `cancelled_*` lines).
 */
function cancelledLine(data: OwnershipTransferCancelledData): string {
  const { audience, cancelledByName, requesterName, receiverName } = data;
  const isRequester = audience === 'requester';
  switch (data.cancelReason) {
    case 'by_owner': {
      if (cancelledByName) {
        return m.notification_ownership_cancelled_row_by_name({
          name: cancelledByName,
        });
      }
      return isRequester
        ? m.notification_ownership_cancelled_by_you()
        : m.notification_ownership_cancelled_row_by_name({
            name: requesterName,
          });
    }
    case 'owner_changed':
      return isRequester
        ? m.notification_ownership_cancelled_row_owner_changed()
        : m.notification_ownership_cancelled_owner_changed_other({
            requesterName,
          });
    case 'receiver_left':
      return isRequester
        ? m.notification_ownership_cancelled_row_receiver_left({ receiverName })
        : m.notification_ownership_cancelled_you_left();
  }
}

/**
 * "Added"'s lines that each open a place of their own: one per open check and
 * one per published Schedule. A row stored before the lists existed has none.
 */
function ministryAddedLinks({ data }: MinistryAddedItem): NotificationLink[] {
  const { ministryId, openChecks = [], publishedSchedules = [] } = data;
  return [
    ...openChecks.map(({ cycleName, checkId }) => ({
      label: m.notification_ministry_added_open_check({ cycleName }),
      target: {
        to: '/app/availability/$checkId' as const,
        params: { checkId },
      },
    })),
    ...publishedSchedules.map(({ cycleName, cycleId }) => ({
      label: m.notification_ministry_added_published_schedule({ cycleName }),
      target: {
        to: '/app/my-schedule/$ministryId/$cycleId' as const,
        params: { ministryId, cycleId },
      },
    })),
  ];
}

/** Who added the person, as leader or with which Roles held now. */
function ministryAddedLine(data: MinistryAddedData): string {
  const { actorName, roleNames } = data;
  if (data.ministryAccessLevel === 'leader') {
    return m.notification_ministry_added_body_leader({ actorName });
  }
  if (roleNames.length === 0) {
    return m.notification_ministry_added_body_volunteer({ actorName });
  }
  return m.notification_ministry_added_body_roles({
    actorName,
    roleNames: new Intl.ListFormat(getLocale(), {
      type: 'conjunction',
    }).format(roleNames),
  });
}

/** T1's inviter-led offer from the frozen facts. */
function ministryInvitationWords(
  data: MinistryInvitationData,
): NotificationWords {
  const { ministryName, churchName, churchTimezone } = data;
  const { ministryAccessLevel, roleNames, expiresAt } = data;
  // A sender who deleted their account is named as such (spec #1545).
  const inviterName = data.inviterName ?? m.person_deleted_account();
  const names = { inviterName, ministryName, churchName };
  const isLeader = ministryAccessLevel === 'leader';
  const expires = m.email_invitation_expires({
    expiresAt: formatInstantOf({ value: expiresAt, timeZone: churchTimezone }),
  });
  return {
    title: isLeader
      ? m.email_invitation_lead_title(names)
      : m.email_invitation_serve_title(names),
    summary: isLeader
      ? m.email_invitation_lead_body_inviter(names)
      : m.email_invitation_serve_body_inviter(names),
    details: [
      ...(roleNames.length > 0
        ? [plain(m.email_invitation_roles({ roles: roleNames.join(', ') }))]
        : []),
      plain(expires),
    ],
  };
}
