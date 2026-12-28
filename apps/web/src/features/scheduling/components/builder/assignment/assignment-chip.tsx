import { m } from '@church/i18n/messages';
import { AssigneeRoleBadge } from './assignee-role-badge';
import type {
  AssignmentChipProps,
  AssignmentSyncState,
} from './assignment-chip.types';
import { DeletedAccountName } from '@/components/deleted-account-name';
import { Badge } from '@/components/ui/badge';
import { useFormControlSize } from '@/components/ui/form-control-size';
import { cn } from '@/lib/utils';

export type {
  AssignmentSyncState,
  ConflictStatus,
} from './assignment-chip.types';

const syncStateLabels = (): Record<AssignmentSyncState, string> => ({
  pending: m.builder_ui_saving(),
  saved: m.builder_ui_saved(),
  failed: m.builder_ui_not_saved(),
});

export function AssignmentChip({
  volunteerName,
  volunteerMembership,
  conflictStatus,
  syncState = 'saved',
  readOnly = false,
  ...buttonProps
}: AssignmentChipProps) {
  const isTouch = useFormControlSize() === 'touch';
  const Tag = readOnly ? 'span' : 'button';
  return (
    <Tag
      {...(readOnly ? {} : { type: 'button', ...buttonProps })}
      className={cn(
        'radius-control builder-chip inline-flex max-w-full items-center justify-between gap-1 border px-2 py-1 text-left text-xs transition-colors',
        isTouch && 'min-h-11 px-3 py-2 text-sm',
        conflictStatus === 'unavailable' &&
          'border-destructive/40 bg-destructive/10',
        conflictStatus === 'double_booked' && 'border-primary/35 bg-primary/8',
        // Dotted rather than dashed: dashed is already the board's vocabulary
        // for "not committed yet" (the Add and Assign pills), and this row IS
        // committed — it is only the round trip that is outstanding. No
        // spinner; a chip that twitches on every write is worse than a chip
        // that reads as provisional.
        syncState === 'pending' && 'border-dotted opacity-60',
        syncState === 'failed' &&
          'border-destructive bg-destructive/10 text-destructive',
      )}
      data-sync-state={syncState}
      data-testid="assignment-chip"
    >
      <span className="flex items-center gap-1 truncate">
        {syncState !== 'saved' ? (
          <span className="sr-only">{syncStateLabels()[syncState]} — </span>
        ) : null}
        {volunteerName === null ? (
          <DeletedAccountName />
        ) : (
          <>
            <span className="truncate" title={volunteerName}>
              {volunteerName}
            </span>
            <AssigneeRoleBadge
              membership={volunteerMembership}
              fullNameOnExpand={volunteerName}
              insideButton={!readOnly}
            />
          </>
        )}
      </span>

      <span className="flex items-center gap-1">
        {conflictStatus && (
          <Badge
            className={cn(
              conflictStatus === 'unavailable'
                ? 'bg-destructive text-white'
                : 'bg-primary text-primary-foreground',
            )}
            data-testid="conflict-badge"
          >
            {conflictStatus === 'unavailable'
              ? m.builder_state_unavailable()
              : m.builder_ui_double_booked()}
          </Badge>
        )}
      </span>
    </Tag>
  );
}
