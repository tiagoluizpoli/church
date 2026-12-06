import { m } from '@church/i18n/messages';
import {
  ChurchAccessRow,
  FutureSettingsPlaceholder,
  MinistriesHeader,
  MinistriesTable,
  PersonIntro,
} from './person-page-parts';
import type { PersonProps } from './person-page-parts.types';
import { WorkspacePage } from '@/components/workspace-page';

/** Option A: Ministries table in the main column, access and future settings in a rail. */
export function PersonPageRail({ person }: PersonProps) {
  return (
    <WorkspacePage>
      <PersonIntro person={person} />
      <div className="person-layout-rail">
        <section aria-labelledby="person-ministries" className="space-y-3">
          <MinistriesHeader person={person} titleId="person-ministries" />
          <MinistriesTable person={person} />
        </section>
        <aside
          aria-labelledby="person-settings"
          className="surface-panel workspace-panel person-rail-panel"
        >
          <h2 id="person-settings" className="workspace-section-title">
            {m.people_p13_tab_access()}
          </h2>
          <ChurchAccessRow person={person} />
          <FutureSettingsPlaceholder />
        </aside>
      </div>
    </WorkspacePage>
  );
}
