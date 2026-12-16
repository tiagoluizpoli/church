import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { Users } from 'lucide-react';
import type {
  CoreNotificationKind,
  MinistryAddedData,
  MinistryAddedItem,
  MinistryInvitationData,
} from '@/features/core/notifications/lib/core-notification-kinds.types';
import type {
  NotificationCategoryDisplay,
  NotificationDetailLine,
  NotificationKinds,
  NotificationLink,
  NotificationWords,
} from '@/shared/components/notification-catalog.types';
import { formatInstantOf } from '@/shared/utils/church-time';

/** Core's one notice category: Ministries and their invitations. */
export const coreNotificationCategory: NotificationCategoryDisplay = {
  label: () => m.notification_category_ministries(),
  Icon: Users,
  tone: 'serve',
};

const plain = (text: string): NotificationDetailLine => ({ text });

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
      return {
        title: leader
          ? m.notification_ministry_leader_level_leader_title(names)
          : m.notification_ministry_leader_level_volunteer_title(names),
        summary: leader
          ? m.notification_ministry_leader_level_leader_body()
          : m.notification_ministry_leader_level_volunteer_body(),
        details: [],
      };
    },
    destination: () => ({ to: '/app' }),
  },
};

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
  const { ministryName, churchName, churchTimezone, inviterName } = data;
  const { ministryAccessLevel, roleNames, expiresAt } = data;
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
