import { m } from '@church/i18n/messages';
import { Circle, CircleCheck } from 'lucide-react';
import type { SetupChecklistProps, SetupStep } from './setup-checklist.types';

/** The six setup facts as a read-only checklist; each step opens its page in a new tab. */
export function SetupChecklist({ progress }: SetupChecklistProps) {
  const steps: SetupStep[] = [
    {
      done: progress.hasMinistry,
      label: m.home_setup_ministry(),
      href: '/app/ministries',
    },
    {
      done: progress.hasMinistryWithSectorsAndRoles,
      label: m.home_setup_sectors_roles(),
      href: '/app/ministries',
    },
    {
      done: progress.hasInvitedLeader,
      label: m.home_setup_leader(),
      href: '/app/people/invitations',
    },
    {
      done: progress.hasEventTemplate,
      label: m.home_setup_template(),
      href: '/app/event-templates',
    },
    // The list turns a paid Module on before the first Cycle; Cycles are Core's.
    {
      done: progress.hasPaidModuleOn,
      label: m.home_setup_module(),
      href: '/app/modules',
    },
    {
      done: progress.hasEverOpenedCycle,
      label: m.home_setup_cycle(),
      href: '/app/cycles',
    },
  ];

  return (
    <div className="space-y-2">
      <h4 className="font-medium">{m.home_setup_title()}</h4>
      <ol className="space-y-2">
        {steps.map(({ done, label, href }) => (
          <li key={label} className="flex items-center gap-2">
            {done ? (
              <CircleCheck aria-hidden className="size-5 text-primary" />
            ) : (
              <Circle aria-hidden className="size-5 text-muted-foreground" />
            )}
            <span className="sr-only">
              {done ? m.home_setup_done() : m.home_setup_to_do()}
            </span>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-4 hover:underline max-md:flex max-md:min-h-11 max-md:items-center max-md:gap-1"
            >
              {label} <span className="sr-only">{m.home_opens_new_tab()}</span>
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}
