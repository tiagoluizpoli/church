import { m } from '@church/i18n/messages';
import { HeaderStatChip } from '@/components/header-stat-chip';
import { accessRoleName } from '@/features/core/people/components/access-roles';
import type { MemberDetailProps } from '@/features/core/people/components/member-detail-page.types';

const NAMED_LEADS = 2;

/** The intro panel's facts: how many Ministries, which ones they lead (two names, then +N), and Church access. */
export function PersonFacts({ person }: MemberDetailProps) {
  const led = person.ministries
    .filter((card) => card.ministryAccessLevel === 'leader')
    .map((card) => card.ministryName);
  const rest = led.slice(NAMED_LEADS);
  const access = person.churchAccess;
  return (
    <ul
      aria-label={m.person_facts_label({ name: person.name })}
      className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:justify-end"
    >
      {/* A 0 says nothing, so neither chip shows one. */}
      {person.ministries.length > 0 ? (
        <li>
          <HeaderStatChip
            testId="person-ministries-chip"
            label={m.person_fact_ministries()}
            value={person.ministries.length}
          />
        </li>
      ) : null}
      {led.length > 0 ? (
        <li>
          <HeaderStatChip
            testId="person-leads-chip"
            label={m.person_fact_leads()}
            value={
              <>
                {led.slice(0, NAMED_LEADS).join(', ')}
                {rest.length > 0 ? (
                  <>
                    {' '}
                    <span aria-hidden="true">
                      {m.person_fact_leads_more({ count: rest.length })}
                    </span>
                    <span className="sr-only">, {rest.join(', ')}</span>
                  </>
                ) : null}
              </>
            }
          />
        </li>
      ) : null}
      {/* For who gives roles: a leader who reads their own gets the tab, not the chip. */}
      {access?.canGiveRoles ? (
        <li>
          <HeaderStatChip
            testId="person-access-chip"
            label={m.person_fact_access()}
            value={
              access.roles.length === 0
                ? m.access_role_member()
                : access.roles
                    .map(({ role }) => accessRoleName(role))
                    .join(', ')
            }
          />
        </li>
      ) : null}
    </ul>
  );
}
