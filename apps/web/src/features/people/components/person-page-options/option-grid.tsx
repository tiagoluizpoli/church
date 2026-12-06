import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import {
  ChurchAccessRow,
  FutureSettingsPlaceholder,
  LevelBadge,
  MinistriesHeader,
  MinistryRoles,
  MinistryRowActions,
  PersonIntro,
} from './person-page-parts';
import type { PersonProps } from './person-page-parts.types';
import { WorkspacePage } from '@/components/workspace-page';

/** Option C: Ministry tiles that fill the width, then a settings list below. */
export function PersonPageGrid({ person }: PersonProps) {
  return (
    <WorkspacePage>
      <PersonIntro person={person} />
      <section aria-labelledby="person-ministries" className="space-y-3">
        <MinistriesHeader person={person} titleId="person-ministries" />
        {person.ministries.length === 0 ? (
          <p className="text-muted-foreground" role="status">
            {m.people_detail_no_ministries()}
          </p>
        ) : (
          <ul className="person-ministry-grid">
            {person.ministries.map((card) => (
              <li
                key={card.membershipId}
                className="surface-panel person-ministry-tile"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to="/app/ministries/$ministryId"
                      params={{ ministryId: card.ministryId }}
                      className="person-ministry-tile-name rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {card.ministryName}
                    </Link>
                    <LevelBadge card={card} />
                  </div>
                  <MinistryRoles card={card} />
                </div>
                <MinistryRowActions person={person} card={card} view={false} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section
        aria-labelledby="person-settings"
        className="surface-panel workspace-panel-lg"
      >
        <h2 id="person-settings" className="workspace-section-title">
          {m.people_p13_tab_access()}
        </h2>
        <ChurchAccessRow person={person} />
        <FutureSettingsPlaceholder />
      </section>
    </WorkspacePage>
  );
}
