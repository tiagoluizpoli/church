import { m } from '@church/i18n/messages';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type {
  BuildVisibleCalendarRowsInput,
  CalendarRowEventIdInput,
  CalendarRowKeyInput,
  CalendarTableColumnsInput,
  CalendarVisibleRow,
  EventTimeBlockRowCellProps,
  ParentRowCellProps,
  RenderCalendarCellInput,
  VisibleRowIdInput,
  WeekLabelInput,
} from './calendar-row.types';
import { HiddenBadge } from './cancelled-visibility';
import { BlockRowActions, EventRowActions } from './cycle-review-row-actions';
import {
  canCancelEventTimeBlock,
  eventStatusBadgeVariant,
  eventStatusLabel,
  formatReviewWindow,
  timeBlockCountLabel,
} from './planning-admin.utils';
import { CancelledBadge } from '@/components/cancelled-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { DataTableColumn } from '@/components/ui/data-table';
import { CutTooltip } from '@/components/ui/tooltip';
import { STRUCK } from '@/lib/struck';
import { cn } from '@/lib/utils';
import { formatCalendarDateOnly } from '@/shared/utils/church-time';

export type {
  BuildVisibleCalendarRowsInput,
  CalendarRowEventIdInput,
  CalendarRowKeyInput,
  CalendarVisibleRow,
  ConfirmDeleteEventTimeBlockInput,
  ConfirmDeleteEventTimeBlockOpenChangeInput,
  RenderCalendarCellInput,
  ToggleEventExpandedInput,
  VisibleRowIdInput,
} from './calendar-row.types';

/** Built per render so the headers follow the active locale. `compact` (below
 * `lg`) leaves out date and horários; the date moves under the name. */
export function calendarTableColumns({
  compact,
}: CalendarTableColumnsInput): DataTableColumn[] {
  const columns: DataTableColumn[] = [
    { id: 'event', name: m.cycle_review_column_event(), isRowHeader: true },
    { id: 'window', name: m.cycle_review_column_when() },
    { id: 'eventTimeBlocks', name: m.cycle_review_column_time_blocks() },
    { id: 'status', name: m.cycle_review_column_status() },
    { id: 'actions', name: m.cycle_review_column_actions() },
  ];
  return compact
    ? columns.filter(({ id }) => id !== 'window' && id !== 'eventTimeBlocks')
    : columns;
}

export function buildVisibleCalendarRows({
  weeks,
  expandedEventIds,
}: BuildVisibleCalendarRowsInput): CalendarVisibleRow[] {
  return weeks.flatMap(({ weekStart, weekEnd, rows }): CalendarVisibleRow[] => [
    { kind: 'week', weekStart, weekEnd },
    ...rows.flatMap((row): CalendarVisibleRow[] => {
      const parentRow: CalendarVisibleRow = { kind: 'parent', row };

      if (!expandedEventIds.has(row.eventId)) {
        return [parentRow];
      }

      return [
        parentRow,
        ...row.eventTimeBlocks.map(
          (eventTimeBlock): CalendarVisibleRow => ({
            kind: 'event-time-block',
            parentId: row.eventId,
            parentStatus: row.status,
            parentStart: row.start,
            parentIsHidden: row.isHidden,
            eventTimeBlockId: eventTimeBlock.eventTimeBlockId,
            label: eventTimeBlock.label,
            startTime: eventTimeBlock.startTime,
            endTime: eventTimeBlock.endTime,
            status: eventTimeBlock.status,
            isHidden: eventTimeBlock.isHidden,
            isOnlyEventTimeBlockInEvent:
              eventTimeBlock.isOnlyEventTimeBlockInEvent,
          }),
        ),
      ];
    }),
  ]);
}

export function visibleRowId({ visibleRow }: VisibleRowIdInput): string {
  if (visibleRow.kind === 'week') return `week-${visibleRow.weekStart}`;

  return visibleRow.kind === 'parent'
    ? `event-${visibleRow.row.eventId}`
    : `event-time-block-${visibleRow.parentId}-${visibleRow.eventTimeBlockId}`;
}

export function calendarRowEventId({
  visibleRow,
}: CalendarRowEventIdInput): string {
  if (visibleRow.kind === 'week') return `week-${visibleRow.weekStart}`;

  return visibleRow.kind === 'parent'
    ? visibleRow.row.eventId
    : visibleRow.parentId;
}

/** `DataTable` keys and identifies each react-aria row by this wrapper's
 * `rowId` return value alone (it has no separate `TableBody` `dependencies`
 * passthrough). React Aria's row Collection memoizes a row's rendered
 * content by that id independent of the items array identity, so every prop
 * a cell actually displays — dialog/pending interaction state as well as the
 * row's own data — must be folded into the id, or state changes (an expand
 * toggle, a delete's pending flag, an edited title) silently fail to reach
 * the DOM. */
export function calendarRowKey({
  visibleRow,
  isExpanded,
  isConfirmingDeleteEventTimeBlock,
  deleteEventTimeBlockPending,
}: CalendarRowKeyInput): string {
  const id = visibleRowId({ visibleRow });
  const dataFingerprint =
    visibleRow.kind === 'week'
      ? visibleRow.weekEnd
      : visibleRow.kind === 'parent'
        ? `${visibleRow.row.title}-${visibleRow.row.location ?? ''}-${visibleRow.row.start}-${visibleRow.row.end}-${visibleRow.row.status}-${visibleRow.row.eventTimeBlocks.length}-${visibleRow.row.isHidden}`
        : `${visibleRow.label}-${visibleRow.startTime}-${visibleRow.endTime}-${visibleRow.isOnlyEventTimeBlockInEvent}-${visibleRow.status}-${visibleRow.parentStatus}-${visibleRow.isHidden}-${visibleRow.parentIsHidden}`;

  return `${id}-${dataFingerprint}-${isExpanded ? 'expanded' : 'collapsed'}-${isConfirmingDeleteEventTimeBlock ? 'deleting-event-time-block' : 'normal'}-${deleteEventTimeBlockPending ? 'event-time-block-pending' : 'event-time-block-idle'}`;
}

/** `Week of 04/01/2027 – 10/01/2027` */
export function weekLabel({ weekStart, weekEnd }: WeekLabelInput): string {
  return m.cycle_review_week({
    start: formatCalendarDateOnly({ value: weekStart }),
    end: formatCalendarDateOnly({ value: weekEnd }),
  });
}

/** Cell content for one calendar `DataTable` row: either a day/event parent
 * row or (when its parent is expanded) one of its time block rows. `DataTable`
 * owns the `TableRow`/`TableCell` wrapper; this only renders what goes
 * inside a given column's cell. */
export function renderCalendarCell({
  item,
  column,
  cycleId,
  isExpanded,
  isReadOnly,
  canView = false,
  cycleStart,
  canPreviewMove = false,
  canEdit = false,
  canCancel = false,
  canCancelBlocks = false,
  isConfirmingDeleteEventTimeBlock,
  deleteEventTimeBlockPending,
  timeZone,
  compact,
  onToggleExpand,
  onDeleteEventTimeBlockOpenChange,
  onDeleteEventTimeBlockConfirm,
}: RenderCalendarCellInput) {
  if (item.kind === 'week') {
    return column.id === 'event' ? (
      <span className="font-semibold">{weekLabel(item)}</span>
    ) : null;
  }

  return item.kind === 'parent' ? (
    <ParentRowCell
      column={column}
      row={item.row}
      cycleId={cycleId}
      isExpanded={isExpanded}
      canView={canView}
      cycleStart={cycleStart}
      canPreviewMove={canPreviewMove}
      canEdit={canEdit}
      canCancel={canCancel}
      timeZone={timeZone}
      compact={compact}
      onToggleExpand={onToggleExpand}
    />
  ) : (
    <EventTimeBlockRowCell
      column={column}
      visibleRow={item}
      cycleId={cycleId}
      canPreviewMove={canPreviewMove}
      canCancelBlock={canCancelEventTimeBlock({
        eventAllows: canCancelBlocks,
        status: item.status,
        start: item.startTime,
      })}
      isReadOnly={isReadOnly}
      cycleStart={cycleStart}
      isConfirmingDelete={isConfirmingDeleteEventTimeBlock}
      deletePending={deleteEventTimeBlockPending}
      timeZone={timeZone}
      compact={compact}
      onDeleteOpenChange={onDeleteEventTimeBlockOpenChange}
      onDeleteConfirm={onDeleteEventTimeBlockConfirm}
    />
  );
}

function ParentRowCell({
  column,
  row,
  cycleId,
  isExpanded,
  canView,
  cycleStart,
  canPreviewMove,
  canEdit,
  canCancel,
  timeZone,
  compact,
  onToggleExpand,
}: ParentRowCellProps) {
  const titleClassName = cn(
    row.status === 'cancelled' && STRUCK,
    row.isHidden && 'opacity-70',
  );
  return (
    <>
      {column.id === 'event' ? (
        <span className="flex items-center gap-2">
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={
              isExpanded
                ? m.cycle_review_collapse_event({ title: row.title })
                : m.cycle_review_expand_event({ title: row.title })
            }
            onClick={() => onToggleExpand({ eventId: row.eventId })}
          >
            {isExpanded ? <ChevronDown /> : <ChevronRight />}
          </Button>
          <span className="flex min-w-0 flex-col">
            {compact ? (
              <CutTooltip content={row.title} className={titleClassName}>
                <span data-cut>{row.title}</span>
              </CutTooltip>
            ) : (
              <span className={titleClassName}>{row.title}</span>
            )}
            {compact ? (
              <span className="whitespace-normal font-normal text-muted-foreground text-xs">
                {formatReviewWindow({
                  start: row.start,
                  end: row.end,
                  cycleStart,
                  timeZone,
                })}
              </span>
            ) : null}
            {row.location ? (
              <span className="font-normal text-muted-foreground text-xs">
                {m.cycle_review_location({ location: row.location })}
              </span>
            ) : null}
          </span>
        </span>
      ) : null}
      {column.id === 'window'
        ? formatReviewWindow({
            start: row.start,
            end: row.end,
            cycleStart,
            timeZone,
          })
        : null}
      {column.id === 'eventTimeBlocks'
        ? timeBlockCountLabel({ count: row.eventTimeBlocks.length })
        : null}
      {column.id === 'status' ? (
        <span className="flex flex-wrap items-center gap-1">
          <Badge variant={eventStatusBadgeVariant({ status: row.status })}>
            {eventStatusLabel({ status: row.status })}
          </Badge>
          {row.isHidden ? <HiddenBadge /> : null}
        </span>
      ) : null}
      {column.id === 'actions' ? (
        <EventRowActions
          cycleId={cycleId}
          row={row}
          canView={canView}
          canPreviewMove={canPreviewMove}
          canEdit={canEdit}
          canCancel={canCancel}
        />
      ) : null}
    </>
  );
}

function EventTimeBlockRowCell({
  column,
  visibleRow,
  cycleId,
  canPreviewMove,
  canCancelBlock,
  isReadOnly,
  cycleStart,
  isConfirmingDelete,
  deletePending,
  timeZone,
  compact,
  onDeleteOpenChange,
  onDeleteConfirm,
}: EventTimeBlockRowCellProps) {
  return (
    <>
      {column.id === 'event' ? (
        <span
          className={cn(
            'pl-8 text-muted-foreground',
            visibleRow.status === 'cancelled' && 'line-through',
            visibleRow.isHidden && 'opacity-70',
          )}
        >
          {visibleRow.label}
          {compact ? (
            <span className="block whitespace-normal text-xs">
              {formatReviewWindow({
                start: visibleRow.startTime,
                end: visibleRow.endTime,
                eventStart: visibleRow.parentStart,
                cycleStart,
                timeZone,
              })}
            </span>
          ) : null}
        </span>
      ) : null}
      {column.id === 'window' ? (
        <span className="text-muted-foreground">
          {formatReviewWindow({
            start: visibleRow.startTime,
            end: visibleRow.endTime,
            eventStart: visibleRow.parentStart,
            cycleStart,
            timeZone,
          })}
        </span>
      ) : null}
      {column.id === 'status' ? (
        <span className="flex flex-wrap items-center gap-1">
          {visibleRow.status === 'cancelled' ? <CancelledBadge /> : null}
          {visibleRow.isHidden ? <HiddenBadge /> : null}
        </span>
      ) : null}
      {column.id === 'actions' ? (
        <BlockRowActions
          cycleId={cycleId}
          eventId={visibleRow.parentId}
          eventTimeBlockId={visibleRow.eventTimeBlockId}
          title={visibleRow.label}
          label={visibleRow.label}
          start={visibleRow.startTime}
          isHidden={visibleRow.isHidden}
          canPreviewMove={canPreviewMove}
          canToggleVisibility={
            visibleRow.status === 'cancelled' && !visibleRow.parentIsHidden
          }
          canCancel={canCancelBlock}
          canDelete={!isReadOnly && visibleRow.status === 'active'}
          deleteDisabled={visibleRow.isOnlyEventTimeBlockInEvent}
          isConfirmingDelete={isConfirmingDelete}
          deletePending={deletePending}
          onDeleteOpenChange={(open) =>
            onDeleteOpenChange({
              eventTimeBlockId: visibleRow.eventTimeBlockId,
              open,
            })
          }
          onDeleteConfirm={() =>
            onDeleteConfirm({
              eventId: visibleRow.parentId,
              eventTimeBlockId: visibleRow.eventTimeBlockId,
            })
          }
        />
      ) : null}
    </>
  );
}
