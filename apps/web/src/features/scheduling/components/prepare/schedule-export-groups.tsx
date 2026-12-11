import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { useEventGroups } from '@/features/ministries/ministry-queries';

interface ScheduleExportGroupsProps {
  ministryId: string;
  cycleId: string;
}

/**
 * The export dialog's Grupos line (#1247): the Ministry's Event groups as the
 * export shows them, and the way to the tab that organizes them.
 */
export function ScheduleExportGroups({
  ministryId,
  cycleId,
}: ScheduleExportGroupsProps) {
  const { data } = useEventGroups({ ministryId });
  const names =
    data && data.groups.length > 0
      ? [
          ...data.groups.map((group) => group.name),
          data.catchAllName ?? m.export_catch_all_default(),
        ].join(' · ')
      : m.export_groups_none();
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm md:text-xs">
      <span className="text-muted-foreground">{m.export_groups_label()}</span>
      <span className="font-medium">{data ? names : null}</span>
      <Link
        to="/app/ministries/$ministryId/event-groups"
        params={{ ministryId }}
        search={{ cycleId }}
        className="inline-flex min-h-11 items-center text-primary underline underline-offset-2 md:min-h-0"
      >
        {m.export_groups_organize()}
      </Link>
    </p>
  );
}
