import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { useQuery } from '@tanstack/react-query';
import { Link, linkOptions } from '@tanstack/react-router';
import {
  Check,
  ChevronRight,
  ClipboardCheck,
  Layers,
  ListChecks,
  Mail,
  MailX,
  UsersRound,
  UserX,
} from 'lucide-react';
import type {
  AttentionRowProps,
  PeopleRowProps,
  ShareLabelInput,
} from './summary-widgets.types';
import { Badge } from '@/components/ui/badge';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { HomeEmpty } from '@/features/home/components/home-empty';
import { HomeError } from '@/features/home/components/home-error';
import type {
  HomeReadProps,
  HomeSectionProps,
} from '@/features/home/components/home-section-props';
import { HomeWidget } from '@/features/home/components/home-widget';
import { homeSectionQueryKey } from '@/features/home/lib/home-query-keys';
import { notificationQueryKey } from '@/features/notifications/lib/notification-cache';
import { notificationUnreadLabel } from '@/features/notifications/lib/notification-unread-label';
import { NO_MINISTRY } from '@/features/people/people-queries';
import {
  adminApi,
  invitationsApi,
  notificationsApi,
  peopleApi,
} from '@/utils/api-instances';

/** Something waiting on the admin: its count large, in the attention colour, and the way in. */
function AttentionRow({ label, count, link, Icon }: AttentionRowProps) {
  return (
    <li>
      <Link
        {...link}
        className="radius-control -mx-2 flex min-h-14 items-center gap-3 px-2 py-2 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span aria-hidden className="dash-chip shrink-0" data-tone="notice">
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1 font-medium">{label}</span>{' '}
        <span className="font-semibold text-2xl text-amber-700 tabular-nums dark:text-amber-400">
          {count}
        </span>
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
      </Link>
    </li>
  );
}

/** Whole percent for display: someone is never 0%, and one person short is never 100%. */
const shareLabel = ({ count, share, total }: ShareLabelInput) =>
  count > 0 && share === 0
    ? '<1'
    : count < total && share === 100
      ? '>99'
      : String(share);

/** One access level: its count, its share of the Church and a meter of that share. Levels overlap (an admin may also lead), so each row stands alone. */
function PeopleRow({ label, count, share, total, tone, link }: PeopleRowProps) {
  return (
    <li>
      <Link
        {...link}
        className="radius-control -mx-2 grid min-h-14 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1.5 px-2 py-2 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="text-sm">{label}</span>{' '}
        <span className="w-12 text-right text-muted-foreground text-sm tabular-nums">
          {shareLabel({ count, share, total })}%
        </span>{' '}
        <span className="w-12 text-right font-semibold tabular-nums">
          {count}
        </span>
        <span
          aria-hidden
          className="col-span-3 block h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <span
            className="dash-fill block h-full rounded-full"
            data-tone={tone}
            style={{ width: `${Math.max(share, count > 0 ? 1 : 0)}%` }}
          />
        </span>
      </Link>
    </li>
  );
}

export function usePeopleCounts({
  churchId,
  userId,
  enabled = true,
}: HomeReadProps) {
  return useQuery({
    queryKey: homeSectionQueryKey({
      section: 'church',
      churchId,
      userId,
      parts: ['people-counts'],
    }),
    queryFn: () => peopleApi.listPeople({ limit: 1 }),
    meta: { showsOwnError: true },
    enabled,
  });
}

export function AdminSummary({ churchId, userId }: HomeSectionProps) {
  const people = usePeopleCounts({ churchId, userId });
  const invitations = useQuery({
    queryKey: homeSectionQueryKey({
      section: 'church',
      churchId,
      userId,
      parts: ['invitation-counts'],
    }),
    queryFn: () => invitationsApi.listInvitations({ limit: 1 }),
    meta: { showsOwnError: true },
  });
  const ministries = useQuery({
    queryKey: homeSectionQueryKey({
      section: 'church',
      churchId,
      userId,
      parts: ['ministry-counts'],
    }),
    queryFn: () => adminApi.listMinistryDirectory({ limit: 1 }),
    meta: { showsOwnError: true },
  });
  const error = people.isError || invitations.isError || ministries.isError;
  const counts = people.data?.counts;
  const serving = counts ? counts.total - counts.withoutMinistry : 0;
  const attention =
    people.data && invitations.data && ministries.data
      ? [
          {
            label: m.home_people_without_ministry(),
            count: people.data.counts.withoutMinistry,
            link: linkOptions({
              to: '/app/people',
              search: { ministryId: NO_MINISTRY },
            }),
            Icon: UserX,
          },
          {
            label: m.home_invites_pending(),
            count: invitations.data.counts.pending,
            link: linkOptions({
              to: '/app/people/invitations',
              search: { status: 'pending' },
            }),
            Icon: Mail,
          },
          {
            label: m.home_invites_expired(),
            count: invitations.data.counts.expired,
            link: linkOptions({
              to: '/app/people/invitations',
              search: { status: 'expired' },
            }),
            Icon: MailX,
          },
          {
            label: m.home_ministries_review(),
            count: ministries.data.counts.review,
            link: linkOptions({
              to: '/app/ministries',
              search: { status: 'review' },
            }),
            Icon: ClipboardCheck,
          },
          {
            label: m.home_ministries_no_sectors(),
            count: ministries.data.counts.noSectors,
            link: linkOptions({
              to: '/app/ministries',
              search: { status: 'no-sectors' },
            }),
            Icon: Layers,
          },
        ]
      : null;
  // The people card needs only its own read; the attention card needs all three.
  const peopleError = people.isError
    ? {
        message: m.home_people_load_error(),
        retry: () => void people.refetch(),
      }
    : undefined;
  const attentionError = error
    ? {
        message: m.home_attention_load_error(),
        retry: () => {
          void people.refetch();
          void invitations.refetch();
          void ministries.refetch();
        },
      }
    : undefined;
  const levels = counts
    ? [
        {
          label: m.home_admins(),
          count: counts.admins,
          tone: 'notice' as const,
          link: linkOptions({ to: '/app/people', search: { access: 'admin' } }),
        },
        {
          label: m.home_leaders(),
          count: counts.leaders,
          tone: 'serve' as const,
          link: linkOptions({
            to: '/app/people',
            search: { access: 'leader' },
          }),
        },
        {
          label: m.home_volunteers(),
          count: counts.volunteers,
          tone: 'time' as const,
          link: linkOptions({
            to: '/app/people',
            search: { access: 'volunteer' },
          }),
        },
      ].map((level) => ({
        ...level,
        total: counts.total,
        share: counts.total
          ? Math.round((level.count * 100) / counts.total)
          : 0,
      }))
    : [];
  const waiting = attention?.filter(({ count }) => count > 0) ?? [];
  const clear = attention?.filter(({ count }) => count === 0) ?? [];
  const locale = getLocale();
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="min-w-0 lg:col-span-7">
        <HomeWidget
          title={m.home_people_group()}
          icon={<UsersRound aria-hidden className="size-4" />}
          tone="agenda"
          loading={people.isPending}
          error={peopleError}
          action={
            <Link
              to="/app/people"
              className="inline-flex min-h-11 items-center underline"
            >
              {m.home_see_all()}
            </Link>
          }
        >
          {counts ? (
            <div className="grid gap-4">
              <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="flex items-baseline gap-2">
                  <span className="font-semibold text-4xl tabular-nums tracking-tight">
                    {counts.total}
                  </span>
                  <span className="text-muted-foreground">
                    {m.home_people_total()}
                  </span>
                </span>{' '}
                <span className="text-muted-foreground text-sm tabular-nums">
                  {m.home_people_serving({ count: serving })}
                </span>
              </p>
              {/* Who serves in some Ministry, of everyone: the one split that never overlaps. */}
              <span
                aria-hidden
                className="block h-3 overflow-hidden rounded-full bg-muted"
              >
                <span
                  className="block h-full rounded-full bg-chart-1"
                  style={{
                    width: `${counts.total ? (serving * 100) / counts.total : 0}%`,
                  }}
                />
              </span>
              <ul className="grid divide-y">
                {levels.map((level) => (
                  <PeopleRow key={level.label} {...level} />
                ))}
              </ul>
            </div>
          ) : null}
        </HomeWidget>
      </div>
      <div className="min-w-0 lg:col-span-5">
        <HomeWidget
          title={m.home_attention_group()}
          icon={<ListChecks aria-hidden className="size-4" />}
          tone="notice"
          loading={
            people.isPending || invitations.isPending || ministries.isPending
          }
          error={attentionError}
          action={
            waiting.length ? (
              <Badge className="tabular-nums">{waiting.length}</Badge>
            ) : null
          }
        >
          {attention ? (
            waiting.length === 0 ? (
              <HomeEmpty
                icon={Check}
                tone="time"
                title={m.home_attention_clear_title()}
              >
                {m.home_attention_clear_body()}
              </HomeEmpty>
            ) : (
              <div className="grid gap-3">
                <ul className="grid divide-y">
                  {waiting.map((row) => (
                    <AttentionRow key={row.label} {...row} />
                  ))}
                </ul>
                {clear.length ? (
                  <p className="flex items-start gap-2 border-t pt-3 text-muted-foreground text-sm">
                    <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {m.home_attention_clear_list({
                      items: new Intl.ListFormat(locale, {
                        type: 'conjunction',
                      }).format(
                        clear.map(({ label }) =>
                          label.toLocaleLowerCase(locale),
                        ),
                      ),
                    })}
                  </p>
                ) : null}
              </div>
            )
          ) : null}
        </HomeWidget>
      </div>
    </div>
  );
}

export function NotificationSummary({ churchId, userId }: HomeSectionProps) {
  const query = useQuery({
    queryKey: notificationQueryKey({ churchId, userId }),
    queryFn: () => notificationsApi.getNotifications(),
    meta: { showsOwnError: true },
  });
  if (query.isPending)
    return (
      <Pending label={m.home_notifications()}>
        <Skeleton className="h-6 w-48" />
      </Pending>
    );
  if (query.isError)
    return (
      <HomeError
        message={m.home_notifications_load_error()}
        onRetry={() => query.refetch()}
      />
    );
  return (
    <Link
      to="/app/notifications"
      className="inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4"
    >
      {m.home_notifications()} ·{' '}
      {notificationUnreadLabel(query.data.unreadCount)}
    </Link>
  );
}
