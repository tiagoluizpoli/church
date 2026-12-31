import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { Link } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import type {
  ArchiveBlockedBody,
  ArchiveBlockedWhileOffProps,
  ArchiveBlocker,
  ArchiveBlockerListProps,
  ArchiveErrorInput,
  ArchiveRemovableWarningProps,
  BlockerItemProps,
  RemovableArchiveUse,
  UseArchiveDialogClassInput,
} from '@/features/core/ministries/components/archive-blockers.types';
import { ModuleTurnOnHint } from '@/shared/components/module-turn-on-hint';
import { useModuleOff } from '@/shared/hooks/use-module-off';

export type {
  ArchiveBlocker,
  RemovableArchiveUse,
} from '@/features/core/ministries/components/archive-blockers.types';

/** The typed locations of a refused archive, or undefined for any other failure. */
export function archiveBlockersOf({
  error,
}: ArchiveErrorInput): ArchiveBlocker[] | undefined {
  if (!isAxiosError<ArchiveBlockedBody>(error)) return undefined;
  if (error.response?.status !== 409) return undefined;
  return error.response.data?.blockers;
}

/**
 * The Ministries whose usual setup a confirmed archive changes: given only
 * while Scheduling is off or the Ministry has stopped it, and nothing else blocks.
 */
export function archiveRemovableOf({
  error,
}: ArchiveErrorInput): RemovableArchiveUse[] | undefined {
  if (!isAxiosError<ArchiveBlockedBody>(error)) return undefined;
  if (error.response?.status !== 409) return undefined;
  const removable = error.response.data?.removable;
  return removable && removable.length > 0 ? removable : undefined;
}

const REMOVABLE_TEXTS = {
  role: m.ministry_role_in_usual_setup_removable,
  sector: m.ministry_sector_in_usual_setup_removable,
};

/** The warning before an archive takes the item out of the times these Ministries serve. */
export function ArchiveRemovableWarning({
  item,
  removable,
}: ArchiveRemovableWarningProps) {
  const ministries = new Intl.ListFormat(getLocale(), {
    type: 'conjunction',
  }).format(removable.map(({ ministryName }) => ministryName));
  return (
    <p className="text-sm" role="alert">
      {REMOVABLE_TEXTS[item]({ ministries })}
    </p>
  );
}

/** Each location opens in a new tab, keeping this page's context. */
function BlockerItem({ blocker }: BlockerItemProps) {
  const newTab = <span className="sr-only"> {m.sectors_opens_new_tab()}</span>;
  if (blocker.kind === 'usual_setup') {
    return (
      <Link
        to="/app/ministries/$ministryId/settings/scheduling"
        params={{ ministryId: blocker.ministryId }}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-4"
      >
        {m.ministry_blocker_usual_setup(blocker)}
        {newTab}
      </Link>
    );
  }
  return (
    <Link
      to="/app/schedules/$ministryId/$cycleId"
      params={{ ministryId: blocker.ministryId, cycleId: blocker.cycleId }}
      target="_blank"
      rel="noopener noreferrer"
      className="underline underline-offset-4"
    >
      {m.ministry_blocker_requirement(blocker)}
      {newTab}
    </Link>
  );
}

const OFF_TEXTS = {
  role: {
    usualSetup: () => m.ministry_role_in_usual_setup_scheduling_off(),
    events: () => m.ministry_role_in_events_scheduling_off(),
  },
  sector: {
    usualSetup: () => m.ministry_sector_in_usual_setup_scheduling_off(),
    events: () => m.ministry_sector_in_events_scheduling_off(),
  },
};

/**
 * The refusal while Scheduling is off. A future Shift's text wins: removing
 * the usual setup lines alone wouldn't let the archive through. A
 * usual setup alone is removable while off, so its refusal comes
 * only from a server that has Scheduling on again, and never offers waiting.
 * Cancelling the Event is no way out: a cancelled one still blocks here.
 */
function ArchiveBlockedWhileOff({
  item,
  blockers,
}: ArchiveBlockedWhileOffProps) {
  const texts = OFF_TEXTS[item];
  if (blockers.every(({ kind }) => kind === 'usual_setup')) {
    return (
      <div className="space-y-2 text-sm" role="alert">
        <p>{texts.usualSetup()}</p>
        <ModuleTurnOnHint />
      </div>
    );
  }
  const cycles = new Map(
    blockers.flatMap((blocker) =>
      blocker.kind === 'usual_setup'
        ? []
        : [[blocker.cycleId, blocker.cycleName] as const],
    ),
  );
  return (
    <div className="space-y-2 text-sm" role="alert">
      <p>{texts.events()}</p>
      <ul className="list-disc space-y-1 pl-5">
        {[...cycles].map(([cycleId, cycleName]) => (
          <li key={cycleId}>{cycleName}</li>
        ))}
      </ul>
      <p>{m.ministry_item_in_events_ways_out_scheduling_off()}</p>
      <ModuleTurnOnHint />
    </div>
  );
}

/** The refusal or warning while Scheduling is off is several lines of text: a wider dialog stays wider than tall. */
export function useArchiveDialogClass({
  blockers = [],
  removable = [],
}: UseArchiveDialogClassInput): string | undefined {
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  return (schedulingOff && blockers.length > 0) || removable.length > 0
    ? 'data-[size=default]:sm:max-w-2xl'
    : undefined;
}

/** Where current planning still uses an item, derived from IDs only. */
export function ArchiveBlockerList({
  item,
  heading,
  blockers,
}: ArchiveBlockerListProps) {
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  if (schedulingOff) {
    return <ArchiveBlockedWhileOff item={item} blockers={blockers} />;
  }
  return (
    <div className="space-y-2 text-sm" role="alert">
      <p>{heading}</p>
      <ul className="list-disc space-y-1 pl-5">
        {blockers.map((blocker) => (
          <li
            key={
              blocker.kind === 'usual_setup'
                ? `${blocker.kind}-${blocker.templateTimeBlockId}`
                : blocker.kind === 'cycle'
                  ? `${blocker.kind}-${blocker.cycleId}`
                  : `${blocker.kind}-${blocker.eventTimeBlockId}`
            }
          >
            <BlockerItem blocker={blocker} />
          </li>
        ))}
      </ul>
    </div>
  );
}
