import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { useRef } from 'react';
import { Badge } from '@/components/ui/badge';
import type { MemberDetailProps } from '@/features/core/people/components/member-detail-page.types';
import { cn } from '@/lib/utils';
import { useActiveTabInView } from '@/shared/hooks/use-active-tab-in-view';

const TAB_CLASS = cn(
  '-mb-px inline-flex min-h-11 items-center gap-2 whitespace-nowrap border-transparent border-b-2 px-3 py-2 font-medium text-muted-foreground text-sm hover:text-foreground md:min-h-0',
  // Inset: the scroll container would clip an outer ring.
  'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
  'data-[status=active]:border-primary data-[status=active]:text-foreground',
);

/** The person page's routed tabs, as in Pessoas and the Ministry; Acesso only when the server sent Church access. */
export function PersonTabs({ person }: MemberDetailProps) {
  const tabList = useRef<HTMLUListElement>(null);
  useActiveTabInView({ tabList });
  const params = { memberId: person.id };
  return (
    <nav aria-label={m.person_tabs_label()}>
      <ul
        ref={tabList}
        className="flex scroll-pe-1 gap-1 overflow-x-auto border-border border-b pe-1 pb-px"
      >
        <li>
          <Link
            to="/app/people/$memberId"
            params={params}
            activeOptions={{ exact: true, includeSearch: false }}
            className={TAB_CLASS}
          >
            {m.person_tab_ministries()}
            {/* The accessible name needs the space; flex layout drops it visually. */}{' '}
            <Badge variant="secondary">{person.ministries.length}</Badge>
          </Link>
        </li>
        {person.churchAccess ? (
          <li>
            <Link
              to="/app/people/$memberId/access"
              params={params}
              className={TAB_CLASS}
            >
              {m.person_tab_access()}
            </Link>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
