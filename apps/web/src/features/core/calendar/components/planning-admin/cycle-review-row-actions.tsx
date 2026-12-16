import { m } from '@church/i18n/messages';
import type { Instant } from '@lunalabs/time';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { CancelledVisibilityAction } from './cancelled-visibility';
import type {
  BlockRowActionsProps,
  EventRowActionsProps,
  RowDialog,
} from './cycle-review-row-actions.types';
import { EventCancelDialog } from './event-cancel-dialog';
import { EventEditPreview } from './event-edit-preview';
import { EventMovePreview } from './event-move-preview';
import {
  RowActions,
  RowActionsMenu,
  RowViewAction,
} from '@/components/row-actions';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';

const ITEM = 'min-h-11 md:min-h-0';

/** An Event row: the eye opens its day page; the ⋯ menu holds move, edit, show/hide, then Cancelar last. */
export function EventRowActions({
  cycleId,
  row,
  isReadOnly,
  canPreviewMove,
  canEdit,
  canCancel,
}: EventRowActionsProps) {
  const [dialog, setDialog] = useState<RowDialog>(null);
  const isCancelled = row.status === 'cancelled';
  const hasMenu = canPreviewMove || canEdit || canCancel || isCancelled;
  const opener = (name: RowDialog) => (open: boolean) =>
    setDialog(open ? name : null);
  const { eventId, title } = row;
  const visibilityAction = row.isHidden
    ? m.event_show_action()
    : m.event_hide_action();
  if (isReadOnly && !hasMenu) return null;
  return (
    <RowActions>
      {isReadOnly ? null : (
        <RowViewAction
          label={m.row_actions_view_label({ name: title })}
          render={
            <Link
              to="/app/cycles/$cycleId/events/$eventId"
              params={{ cycleId, eventId }}
            />
          }
        />
      )}
      {hasMenu ? (
        <RowActionsMenu label={m.row_actions_menu_label({ name: title })}>
          {canPreviewMove ? (
            <DropdownMenuItem
              className={ITEM}
              onClick={() => setDialog('move')}
            >
              {m.event_move_preview_action()}
            </DropdownMenuItem>
          ) : null}
          {canEdit ? (
            <DropdownMenuItem
              className={ITEM}
              onClick={() => setDialog('edit')}
            >
              {m.event_edit_preview_action()}
            </DropdownMenuItem>
          ) : null}
          {isCancelled ? (
            <DropdownMenuItem
              className={ITEM}
              onClick={() => setDialog('visibility')}
            >
              {visibilityAction}
            </DropdownMenuItem>
          ) : null}
          {canCancel ? (
            <DropdownMenuItem
              className={ITEM}
              variant="destructive"
              onClick={() => setDialog('cancel')}
            >
              {m.event_cancel_action()}
            </DropdownMenuItem>
          ) : null}
        </RowActionsMenu>
      ) : null}
      {canPreviewMove ? (
        <EventMovePreview
          cycleId={cycleId}
          eventId={eventId}
          title={title}
          start={row.start as Instant}
          open={dialog === 'move'}
          onOpenChange={opener('move')}
        />
      ) : null}
      {canEdit ? (
        <EventEditPreview
          cycleId={cycleId}
          eventId={eventId}
          title={title}
          start={row.start as Instant}
          end={row.end as Instant}
          eventTimeBlocks={row.eventTimeBlocks}
          open={dialog === 'edit'}
          onOpenChange={opener('edit')}
        />
      ) : null}
      {isCancelled ? (
        <CancelledVisibilityAction
          cycleId={cycleId}
          eventId={eventId}
          title={title}
          isHidden={row.isHidden}
          open={dialog === 'visibility'}
          onOpenChange={opener('visibility')}
        />
      ) : null}
      {canCancel ? (
        <EventCancelDialog
          cycleId={cycleId}
          eventId={eventId}
          title={title}
          open={dialog === 'cancel'}
          onOpenChange={opener('cancel')}
        />
      ) : null}
    </RowActions>
  );
}

/** A time block row: no page of its own, so the ⋯ menu alone, with Cancelar and Excluir last. */
export function BlockRowActions({
  cycleId,
  eventId,
  eventTimeBlockId,
  title,
  label,
  start,
  isHidden,
  canPreviewMove,
  canToggleVisibility,
  canCancel,
  canDelete,
  deleteDisabled,
  isConfirmingDelete,
  deletePending,
  onDeleteOpenChange,
  onDeleteConfirm,
}: BlockRowActionsProps) {
  const [dialog, setDialog] = useState<RowDialog>(null);
  const opener = (name: RowDialog) => (open: boolean) =>
    setDialog(open ? name : null);
  const visibilityAction = isHidden
    ? m.event_show_block_action()
    : m.event_hide_block_action();
  if (!canPreviewMove && !canToggleVisibility && !canCancel && !canDelete)
    return null;
  return (
    <RowActions>
      <RowActionsMenu label={m.row_actions_menu_label({ name: title })}>
        {canPreviewMove ? (
          <DropdownMenuItem className={ITEM} onClick={() => setDialog('move')}>
            {m.event_move_preview_action()}
          </DropdownMenuItem>
        ) : null}
        {canToggleVisibility ? (
          <DropdownMenuItem
            className={ITEM}
            onClick={() => setDialog('visibility')}
          >
            {visibilityAction}
          </DropdownMenuItem>
        ) : null}
        {canCancel ? (
          <DropdownMenuItem
            className={ITEM}
            variant="destructive"
            onClick={() => setDialog('cancel')}
          >
            {m.event_cancel_block_action()}
          </DropdownMenuItem>
        ) : null}
        {canDelete ? (
          <DropdownMenuItem
            className={ITEM}
            variant="destructive"
            disabled={deleteDisabled}
            onClick={() => onDeleteOpenChange(true)}
          >
            {m.cycle_review_delete_time_block_confirm()}
          </DropdownMenuItem>
        ) : null}
      </RowActionsMenu>
      {canPreviewMove ? (
        <EventMovePreview
          cycleId={cycleId}
          eventId={eventId}
          eventTimeBlockId={eventTimeBlockId}
          title={title}
          start={start as Instant}
          open={dialog === 'move'}
          onOpenChange={opener('move')}
        />
      ) : null}
      {canToggleVisibility ? (
        <CancelledVisibilityAction
          cycleId={cycleId}
          eventId={eventId}
          eventTimeBlockId={eventTimeBlockId}
          title={title}
          isHidden={isHidden}
          open={dialog === 'visibility'}
          onOpenChange={opener('visibility')}
        />
      ) : null}
      {canCancel ? (
        <EventCancelDialog
          cycleId={cycleId}
          eventId={eventId}
          eventTimeBlockId={eventTimeBlockId}
          title={title}
          open={dialog === 'cancel'}
          onOpenChange={opener('cancel')}
        />
      ) : null}
      {canDelete && !deleteDisabled ? (
        <AlertDialog
          open={isConfirmingDelete}
          onOpenChange={onDeleteOpenChange}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {m.cycle_review_delete_time_block_title()}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {m.cycle_review_delete_time_block_description({ label })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deletePending}>
                {m.cycle_review_cancel()}
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={deletePending}
                onClick={onDeleteConfirm}
              >
                {deletePending
                  ? m.cycle_review_deleting()
                  : m.cycle_review_delete_time_block_confirm()}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </RowActions>
  );
}
