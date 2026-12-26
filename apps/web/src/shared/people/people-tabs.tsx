import { m } from '@church/i18n/messages';
import { Link, useRouterState } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const TAB_CLASS = cn(
  '-mb-px inline-flex min-h-11 items-center gap-2 whitespace-nowrap border-transparent border-b-2 px-3 py-2 font-medium text-muted-foreground text-sm hover:text-foreground md:min-h-0',
  // Inset: the scroll container would clip an outer ring.
  'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
  'data-[status=active]:border-primary data-[status=active]:text-foreground',
);

interface PeopleTabsProps {
  /** The server's scope-wide pending count (expired excluded); no badge until it is known. */
  pendingInvitations?: number;
}

/** Pessoas' routed tabs, following the Ministry workspace's pattern; each tab owns its own search params. */
export function PeopleTabs({ pendingInvitations }: PeopleTabsProps) {
  const tabList = useRef<HTMLUListElement>(null);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Keeps the active tab on screen in a narrow, scrolling bar. Instant, never smooth.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run on navigation
  useEffect(() => {
    tabList.current
      ?.querySelector('[data-status="active"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  return (
    <nav aria-label={m.people_tabs_label()}>
      <ul
        ref={tabList}
        className="flex scroll-pe-1 gap-1 overflow-x-auto border-border border-b pe-1 pb-px"
      >
        <li>
          <Link
            to="/app/people"
            activeOptions={{ exact: true, includeSearch: false }}
            className={TAB_CLASS}
          >
            {m.people_tab_members()}
          </Link>
        </li>
        <li>
          <Link
            to="/app/people/invitations"
            activeOptions={{ includeSearch: false }}
            className={TAB_CLASS}
          >
            {m.people_tab_invitations()}
            {/* The accessible name needs the space; flex layout drops it visually. */}
            {pendingInvitations ? ' ' : null}
            {pendingInvitations ? (
              <Badge variant="secondary">
                <span aria-hidden="true">{pendingInvitations}</span>
                <span className="sr-only">
                  {pendingInvitations === 1
                    ? m.people_tab_invitations_pending_one()
                    : m.people_tab_invitations_pending_other({
                        count: pendingInvitations,
                      })}
                </span>
              </Badge>
            ) : null}
          </Link>
        </li>
      </ul>
    </nav>
  );
}
