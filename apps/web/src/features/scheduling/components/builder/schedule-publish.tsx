import { m } from '@church/i18n/messages';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { availabilityStatusQuery } from '@/features/scheduling/components/availability-status-query';
import { useSchedule } from '@/features/scheduling/hooks/use-schedule';
import { builderErrorMessage } from '@/features/scheduling/utils/builder/cycle-builder-error.utils';
import {
  publishGapsMessage,
  publishUnansweredMessage,
} from '@/features/scheduling/utils/publish-gaps-message';
import { adminApi } from '@/utils/api-instances';

interface SchedulePublishProps {
  ministryId: string;
  cycleId: string;
  /** Touch-sized below `lg`, filling its row beside "Mais ações". */
  className?: string;
}

/**
 * Montar escala's Publicar, the Schedule's one way to publish. Its rules come
 * from the Schedule summary, not the board: the open places are the server's
 * `gapCount`, which leaves out started Shifts, and the unanswered warning is
 * the answers panel's count of people asked who have not answered. The board decides whether
 * it shows.
 */
export function SchedulePublish({
  ministryId,
  cycleId,
  className,
}: SchedulePublishProps) {
  const [open, setOpen] = useState(false);
  // The server refused the publish as below target, with this many places open.
  const [refusedGapCount, setRefusedGapCount] = useState<number>();
  const isRefused = refusedGapCount !== undefined;
  const nobodyReasonId = useId();
  const closeConfirmation = () => {
    setOpen(false);
    setRefusedGapCount(undefined);
  };
  const schedule = useSchedule({
    ministryId,
    cycleId,
    // The board's route reads it first and keeps it fresh: no second read on mount.
    refetchOnMount: false,
  });
  const { data } = schedule;
  // The answers panel's own read: who was asked and who answered.
  const answers = useQuery({
    ...availabilityStatusQuery({ cycleId, ministryId }),
    enabled:
      data !== undefined &&
      data.stage !== 'to_prepare' &&
      data.stage !== 'not_serving',
  });
  const queryClient = useQueryClient();
  async function refreshSchedule() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['prepare-schedules'] }),
      queryClient.invalidateQueries({
        queryKey: ['cycle-builder', cycleId, ministryId],
      }),
      queryClient.invalidateQueries({
        queryKey: ['prepare-cycle-participation', ministryId, cycleId],
      }),
    ]);
  }
  const publish = useMutation({
    mutationFn: () =>
      adminApi.publishCycle(
        cycleId,
        { confirmBelowFull: isRefused || (data?.gapCount ?? 0) > 0 },
        { ministryId },
      ),
    onSuccess: async (result) => {
      await refreshSchedule();
      // A refusal keeps the confirmation open: the server saw gaps the summary
      // did not, and the leader can confirm with its count.
      if (!result.published) {
        setRefusedGapCount(result.gapCount);
        return;
      }
      closeConfirmation();
      toast.success(m.builder_logic_cycle_published());
    },
    onError: (error) => {
      // Somebody may have been taken off while this was open: read it again.
      void schedule.refetch();
      toast.error(
        builderErrorMessage({ error, fallback: m.common_publish_failed() }),
      );
    },
  });
  // The board changes the open places as the leader works; the summary does not
  // follow it, so the confirmation reads it again and waits for that read.
  const openConfirmation = () => {
    setOpen(true);
    void schedule.refetch();
    if (answers.isEnabled) void answers.refetch();
  };
  const reading = schedule.isFetching || answers.isFetching;
  if (!data) return null;
  const pending = answers.data
    ? answers.data.asked - answers.data.confirmed
    : 0;
  const openPlaces = refusedGapCount ?? data.gapCount;
  // The server's count: it refuses to publish a Schedule with nobody on it.
  const nobody = !reading && data.assignedCount === 0;
  const places =
    openPlaces > 0
      ? publishGapsMessage({ count: openPlaces })
      : m.builder_ui_publish_full();
  return (
    <>
      <Button
        type="button"
        className={className}
        disabled={publish.isPending}
        onClick={openConfirmation}
      >
        {publish.isPending ? <Spinner /> : null}
        {m.builder_ui_publish()}
      </Button>
      <ResponsiveFormSurface
        open={open}
        onOpenChange={(value) => {
          if (publish.isPending) return;
          if (value) setOpen(true);
          else closeConfirmation();
        }}
        title={m.builder_ui_publish_title()}
        description={nobody ? m.builder_ui_publish_nobody() : places}
        footer={
          <>
            <Button
              variant="outline"
              disabled={publish.isPending}
              onClick={closeConfirmation}
            >
              {m.builder_ui_cancel()}
            </Button>
            <Button
              disabled={publish.isPending || reading}
              // With nobody to tell, off but focusable, so its reason is read.
              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              aria-disabled={nobody || undefined}
              aria-describedby={nobody ? nobodyReasonId : undefined}
              onClick={() => {
                if (!nobody) publish.mutate();
              }}
            >
              {publish.isPending ? <Spinner /> : null}
              {m.builder_ui_publish()}
            </Button>
          </>
        }
      >
        {nobody ? (
          <p id={nobodyReasonId} className="text-sm">
            {m.builder_ui_publish_nobody_reason()}
          </p>
        ) : (
          <>
            <p className="text-sm">{m.prepare_publish_notifications()}</p>
            {pending > 0 ? (
              <p className="text-sm">
                {publishUnansweredMessage({ count: pending })}
              </p>
            ) : null}
          </>
        )}
      </ResponsiveFormSurface>
    </>
  );
}
