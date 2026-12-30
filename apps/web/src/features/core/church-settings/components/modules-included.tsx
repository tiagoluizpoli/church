import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { Bell, CalendarDays, Church, Gift, Layers, Users } from 'lucide-react';
import { useId } from 'react';
import { ToneChip } from '@/shared/components/tone-chip';

const INCLUDED = [
  {
    icon: Users,
    tone: 'serve',
    name: m.church_modules_included_people,
    to: '/app/people',
  },
  {
    icon: Layers,
    tone: 'agenda',
    name: m.church_modules_included_ministries,
    to: '/app/ministries',
  },
  {
    icon: CalendarDays,
    tone: 'time',
    name: m.church_modules_included_events,
    to: '/app/cycles',
  },
  {
    icon: Church,
    tone: 'church',
    name: m.church_modules_included_identity,
    to: '/app/church-identity',
  },
  {
    icon: Bell,
    tone: 'notice',
    name: m.church_modules_included_notifications,
    to: '/app/notifications',
  },
] as const;

/** What every Church has, always on; each name opens its screen. */
export function ModulesIncluded() {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="surface-panel workspace-panel-lg grow space-y-1.5"
    >
      <div className="flex items-center gap-3">
        <ToneChip icon={Gift} tone="notice" />
        <h2 id={titleId} className="workspace-section-title">
          {m.church_modules_included_title()}
        </h2>
      </div>
      <ul className="text-sm">
        {INCLUDED.map(({ icon, tone, name, to }) => (
          <li key={to}>
            <Link
              to={to}
              className="radius-control flex min-h-11 items-center gap-3 py-1.5 font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring md:min-h-0"
            >
              <ToneChip icon={icon} tone={tone} />
              {name()}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
