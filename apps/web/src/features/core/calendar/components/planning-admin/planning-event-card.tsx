import { m } from '@church/i18n/messages';
import { useEffect, useRef, useState } from 'react';
import { HiddenBadge } from './cancelled-visibility';
import { BlockRowActions, EventRowActions } from './cycle-review-row-actions';
import {
  canCancelEventTimeBlock,
  eventStatusBadgeVariant,
  eventStatusLabel,
  formatReviewWindow,
  timeBlockCountLabel,
} from './planning-admin.utils';
import type {
  ConfirmState,
  PlanningEventCardProps,
} from './planning-event-card.types';
import { CancelledBadge } from '@/components/cancelled-badge';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';

export type { PlanningEventCardProps } from './planning-event-card.types';

export function PlanningEventCard({
  row,
  cycleId,
  isReadOnly,
  canView,
  cycleStart,
  canPreviewMove = false,
  canEdit = false,
  canCancel = false,
  canCancelBlocks = false,
  deleteEventTimeBlockPending,
  onDeleteEventTimeBlockConfirm,
}: PlanningEventCardProps) {
  const [confirmState, setConfirmState] = useState<ConfirmState>({
    kind: 'none',
  });
  const { churchTimezone } = useTimezone();
  const isCancelled = row.status === 'cancelled';

  /** Auto-close the confirm dialog on the falling edge of pending (mutation
   * settled) instead of synchronously in the click handler — otherwise the
   * dialog disappears before `deleteEventTimeBlockPending` ever
   * gets a chance to render, leaving no visible feedback during the delete. */
  const prevDeleteEventTimeBlockPendingRef = useRef(
    deleteEventTimeBlockPending,
  );
  useEffect(() => {
    if (
      prevDeleteEventTimeBlockPendingRef.current &&
      !deleteEventTimeBlockPending
    ) {
      setConfirmState((current) =>
        current.kind === 'event-time-block' ? { kind: 'none' } : current,
      );
    }
    prevDeleteEventTimeBlockPendingRef.current = deleteEventTimeBlockPending;
  }, [deleteEventTimeBlockPending]);

  return (
    <div
      className={cn(
        'surface-subtle workspace-panel',
        isCancelled && 'opacity-60',
        row.isHidden && 'border-dashed',
      )}
      data-testid="planning-event-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div
          className={cn(
            'min-w-0 space-y-1',
            row.isHidden && 'text-muted-foreground',
          )}
        >
          <div
            className={cn(
              'font-medium text-base',
              isCancelled && 'line-through',
            )}
          >
            {row.title}
          </div>
          {row.location ? (
            <div className="text-muted-foreground text-xs">
              {m.cycle_review_location({ location: row.location })}
            </div>
          ) : null}
          <div className="text-muted-foreground text-xs">
            {formatReviewWindow({
              start: row.start,
              end: row.end,
              cycleStart,
              timeZone: churchTimezone,
            })}
          </div>
          <div className="text-muted-foreground text-xs">
            {timeBlockCountLabel({ count: row.eventTimeBlocks.length })}
          </div>
          {/* Under the facts, so a long name keeps the actions top right. */}
          <div className="flex flex-wrap items-center gap-1">
            <Badge variant={eventStatusBadgeVariant({ status: row.status })}>
              {eventStatusLabel({ status: row.status })}
            </Badge>
            {row.isHidden ? <HiddenBadge /> : null}
          </div>
        </div>
        <div className="shrink-0">
          <EventRowActions
            cycleId={cycleId}
            row={row}
            canView={canView}
            canPreviewMove={canPreviewMove}
            canEdit={canEdit}
            canCancel={canCancel}
          />
        </div>
      </div>

      {row.eventTimeBlocks.length > 0 ? (
        <ul className="mt-3 space-y-2 text-muted-foreground text-xs">
          {row.eventTimeBlocks.map((eventTimeBlock) => (
            <li
              key={eventTimeBlock.eventTimeBlockId}
              data-testid="planning-event-time-block-item"
              className="flex items-center justify-between gap-2"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span
                  className={cn(
                    eventTimeBlock.status === 'cancelled' && 'line-through',
                    eventTimeBlock.isHidden && 'opacity-70',
                  )}
                >
                  <span>{eventTimeBlock.label}</span> ·{' '}
                  <span>
                    {formatReviewWindow({
                      start: eventTimeBlock.startTime,
                      end: eventTimeBlock.endTime,
                      eventStart: row.start,
                      cycleStart,
                      timeZone: churchTimezone,
                    })}
                  </span>
                </span>
                {eventTimeBlock.status === 'cancelled' ? (
                  <CancelledBadge />
                ) : null}
                {eventTimeBlock.isHidden ? <HiddenBadge /> : null}
              </span>
              <BlockRowActions
                cycleId={cycleId}
                eventId={row.eventId}
                eventTimeBlockId={eventTimeBlock.eventTimeBlockId}
                title={`${row.title} · ${eventTimeBlock.label}`}
                label={eventTimeBlock.label}
                start={eventTimeBlock.startTime}
                isHidden={eventTimeBlock.isHidden}
                canPreviewMove={
                  canPreviewMove && eventTimeBlock.status === 'active'
                }
                canToggleVisibility={
                  eventTimeBlock.status === 'cancelled' && !row.isHidden
                }
                canCancel={canCancelEventTimeBlock({
                  eventAllows: canCancelBlocks,
                  status: eventTimeBlock.status,
                  start: eventTimeBlock.startTime,
                })}
                canDelete={!isReadOnly && eventTimeBlock.status === 'active'}
                deleteDisabled={eventTimeBlock.isOnlyEventTimeBlockInEvent}
                isConfirmingDelete={
                  confirmState.kind === 'event-time-block' &&
                  confirmState.eventTimeBlockId ===
                    eventTimeBlock.eventTimeBlockId
                }
                deletePending={deleteEventTimeBlockPending}
                onDeleteOpenChange={(open) =>
                  setConfirmState(
                    open
                      ? {
                          kind: 'event-time-block',
                          eventTimeBlockId: eventTimeBlock.eventTimeBlockId,
                        }
                      : { kind: 'none' },
                  )
                }
                onDeleteConfirm={() =>
                  onDeleteEventTimeBlockConfirm({
                    eventId: row.eventId,
                    eventTimeBlockId: eventTimeBlock.eventTimeBlockId,
                  })
                }
              />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
