import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { CANCELLATION_NOTICE_READS } from './event-cancel-dialog';
import { refreshPlanning } from './refresh-planning';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useCalendarChangeReads } from '@/shared/components/calendar-change-reads';
import { requestErrorMessage } from '@/shared/utils/request-error-message';
import { adminApi } from '@/utils/api-instances';

/** Marks a cancelled Event or time block that only ChurchAdmins still see. */
export function HiddenBadge() {
  return (
    <Badge variant="outline" className="shrink-0">
      <EyeOff />
      {m.event_status_hidden()}
    </Badge>
  );
}

export interface CancelledVisibilityActionProps {
  cycleId: string;
  eventId: string;
  /** Hides or shows only this block through the nested endpoint. */
  eventTimeBlockId?: string;
  title: string;
  isHidden: boolean;
  size?: 'touch' | 'icon-xs';
  /** Controlled from a row's ⋯ menu: the dialog opens with this and renders no trigger of its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** Hides a cancelled Event or time block, or shows it again, once confirmed. */
export function CancelledVisibilityAction({
  cycleId,
  eventId,
  eventTimeBlockId,
  title,
  isHidden,
  size = 'touch',
  open: openProp,
  onOpenChange,
}: CancelledVisibilityActionProps) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  const queryClient = useQueryClient();
  const { openEventCancelled } = useCalendarChangeReads();
  const change = useMutation({
    mutationFn: (hidden: boolean) =>
      eventTimeBlockId
        ? adminApi.setPlanningEventTimeBlockHidden(
            cycleId,
            eventId,
            eventTimeBlockId,
            { hidden },
          )
        : adminApi.setPlanningEventHidden(cycleId, eventId, { hidden }),
    onSuccess: () => {
      setOpen(false);
      return refreshPlanning({
        queryClient,
        cycleId,
        reads: [CANCELLATION_NOTICE_READS, ...openEventCancelled],
      });
    },
  });
  const hideAction = eventTimeBlockId
    ? m.event_hide_block_action()
    : m.event_hide_action();
  const showAction = eventTimeBlockId
    ? m.event_show_block_action()
    : m.event_show_action();
  const action = isHidden ? showAction : hideAction;
  const Icon = isHidden ? Eye : EyeOff;

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) change.reset();
  };

  return (
    <>
      {openProp === undefined ? (
        <Button
          type="button"
          size={size}
          variant="ghost"
          aria-label={m.event_visibility_action_label({ action, title })}
          onClick={() => setOpen(true)}
        >
          <Icon className="size-3.5" />
          {size === 'touch' ? action : null}
        </Button>
      ) : null}
      <AlertDialog open={open} onOpenChange={changeOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {isHidden
                ? m.event_show_title({ title })
                : m.event_hide_title({ title })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isHidden
                ? m.event_show_description()
                : m.event_hide_description()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {change.error ? (
            <p role="alert" className="text-destructive text-sm">
              {requestErrorMessage(change.error)}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={change.isPending}>
              {m.event_editor_cancel()}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={change.isPending}
              onClick={() => change.mutate(!isHidden)}
            >
              {change.isPending ? <Spinner /> : null}
              {action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
