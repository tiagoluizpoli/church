import { m } from '@church/i18n/messages';
import { useState } from 'react';
import {
  ChurchAccessRow,
  FutureSettingsPlaceholder,
  MinistriesHeader,
  MinistriesTable,
  PersonIntro,
} from './person-page-parts';
import type { PersonProps } from './person-page-parts.types';
import { Badge } from '@/components/ui/badge';
import { WorkspacePage } from '@/components/workspace-page';

const TABS = ['ministries', 'settings'] as const;
type PersonTab = (typeof TABS)[number];

/**
 * Option B: one tab per kind of thing about the person. The prototype keeps the
 * tab in state; the real page would use routed tabs, as Pessoas and the Ministry do.
 */
export function PersonPageTabs({ person }: PersonProps) {
  // Prototype: `&tab=settings` opens the second tab for screenshots.
  const [tab, setTab] = useState<PersonTab>(
    new URLSearchParams(window.location.search).get('tab') === 'settings'
      ? 'settings'
      : 'ministries',
  );
  return (
    <WorkspacePage>
      <PersonIntro person={person} />
      <div role="tablist" className="person-tabs" aria-label={person.name}>
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`person-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`person-panel-${id}`}
            className="person-tab"
            onClick={() => setTab(id)}
          >
            {id === 'ministries'
              ? m.people_p13_tab_ministries()
              : m.people_p13_tab_access()}
            {id === 'ministries' ? (
              <Badge variant="secondary">{person.ministries.length}</Badge>
            ) : null}
          </button>
        ))}
      </div>
      {tab === 'ministries' ? (
        <section
          role="tabpanel"
          id="person-panel-ministries"
          aria-labelledby="person-tab-ministries"
          className="space-y-3"
        >
          <MinistriesHeader
            person={person}
            titleId="person-ministries"
            hideTitle
          />
          <MinistriesTable person={person} />
        </section>
      ) : (
        <section
          role="tabpanel"
          id="person-panel-settings"
          aria-labelledby="person-tab-settings"
          className="surface-panel workspace-panel-lg"
        >
          <ChurchAccessRow person={person} />
          <FutureSettingsPlaceholder />
        </section>
      )}
    </WorkspacePage>
  );
}
