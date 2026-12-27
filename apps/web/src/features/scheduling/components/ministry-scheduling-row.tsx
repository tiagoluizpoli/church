import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatCalendarDay, parseInstant, today } from '@lunalabs/time';
import { useId, useRef, useState } from 'react';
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
import { Label } from '@/components/ui/label';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { MinistrySchedulingMinutes } from '@/features/scheduling/components/ministry-scheduling-minutes';
import type {
  StopEnd,
  StopEndInput,
} from '@/features/scheduling/components/ministry-scheduling-row.types';
import {
  useMinistryScheduling,
  useSaveMinistryServing,
} from '@/features/scheduling/hooks/use-ministry-scheduling';
import { useSchedulingLocked } from '@/features/scheduling/hooks/use-scheduling-locked';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import type { MinistryModuleRowProps } from '@/shared/components/ministry-sections.types';
import { RetryAlert } from '@/shared/components/retry-alert';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { useTimezone } from '@/shared/hooks/use-timezone';

/** The last day a stop waits for, in the Church's time zone, and its Cycles. */
function stopEnd({
  after: { lastEnd, cycleNames },
  timeZone,
}: StopEndInput): StopEnd {
  const instant = parseInstant({ value: lastEnd });
  const cycles = new Intl.ListFormat(getLocale(), { type: 'conjunction' });
  return {
    date: formatCalendarDay({ day: today({ instant, timeZone }) }),
    cycles: cycles.format(cycleNames),
  };
}

/** Scheduling's row of the Módulos card: whether the Ministry serves it, saved at once (only a stop that has to wait asks first), and its minutes, saved with Save. */
export function MinistrySchedulingRow({ ministryId }: MinistryModuleRowProps) {
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const record = { churchId, ministryId };
  const canSwitch = access.can({
    permission: 'scheduling:ministry-settings.change',
    record,
  });
  const canChangeMinutes = access.can({
    permission: 'scheduling:ministry-minutes.change',
    record,
  });
  // While locked nobody can switch it, so the line would be wrong.
  const isLocked = useSchedulingLocked();
  const saysWhoSwitches = !canSwitch && !isLocked;
  const scheduling = useMinistryScheduling({ ministryId });
  const save = useSaveMinistryServing({ ministryId });
  const [confirming, setConfirming] = useState(false);
  const switchRef = useRef<HTMLElement>(null);
  const switchId = useId();
  const descriptionId = useId();
  const whoSwitchesId = useId();
  const { churchTimezone } = useTimezone();

  if (scheduling.isPending) {
    return (
      <Pending label={m.ministry_module_volunteer_scheduling_name()}>
        <Skeleton className="h-11 w-full" />
      </Pending>
    );
  }
  if (!scheduling.data) {
    return (
      <RetryAlert
        testId="ministry-scheduling-error"
        message={m.ministry_module_volunteer_scheduling_load_failed()}
        onRetry={() => scheduling.refetch()}
      />
    );
  }

  const {
    state,
    stopWouldWait,
    stopWouldEndAfter,
    stoppingAfter,
    prepMinutes,
    wrapUpMinutes,
  } = scheduling.data;
  // The same answer before and after the stop, so the dialog keeps its text as it closes.
  const endsAfter = stoppingAfter ?? stopWouldEndAfter;
  const end = endsAfter
    ? stopEnd({ after: endsAfter, timeZone: churchTimezone })
    : null;
  const isStopping = state === 'stopping';
  // The switch answers at once; a failed save puts it back.
  const isOn = save.isPending ? save.variables.serving : state === 'serving';

  const change = (serving: boolean) => {
    if (save.isPending) return;
    if (!serving && stopWouldWait) {
      setConfirming(true);
      return;
    }
    save.mutate({ serving });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor={switchId} className="text-sm">
              {m.ministry_module_volunteer_scheduling_name()}
            </Label>
            <span aria-live="polite" className="inline-flex">
              {isStopping ? (
                <Badge
                  variant="outline"
                  className="border-amber-600/40 bg-amber-500/8 text-amber-700 dark:text-amber-300"
                >
                  {m.ministry_module_stopping()}
                </Badge>
              ) : null}
            </span>
          </div>
          <p id={descriptionId} className="text-muted-foreground text-sm">
            {state === 'stopped'
              ? m.ministry_module_volunteer_scheduling_stopped()
              : m.ministry_module_volunteer_scheduling_description()}
          </p>
          {saysWhoSwitches ? (
            <p id={whoSwitchesId} className="text-muted-foreground text-sm">
              {m.ministry_module_who_switches()}
            </p>
          ) : null}
          {/* Announced: a stop confirmed after its day changed says the new one here. */}
          <div aria-live="polite" className="empty:hidden">
            {isStopping && end ? (
              <p className="font-medium text-sm">
                {m.ministry_module_stopping_until(end)}
              </p>
            ) : null}
          </div>
        </div>
        <Switch
          ref={switchRef}
          id={switchId}
          aria-describedby={
            saysWhoSwitches
              ? `${descriptionId} ${whoSwitchesId}`
              : descriptionId
          }
          checked={isOn}
          disabled={!canSwitch}
          onCheckedChange={change}
        />
      </div>
      {isStopping && canSwitch ? (
        <Button
          type="button"
          variant="outline"
          className="max-md:min-h-11"
          disabled={save.isPending}
          onClick={() => {
            // This button leaves with the stop; the switch it turns on stays.
            switchRef.current?.focus();
            change(true);
          }}
        >
          {m.ministry_module_cancel_stop()}
        </Button>
      ) : null}
      {save.isError ? (
        <p role="alert" className="text-destructive text-sm">
          {m.ministry_module_volunteer_scheduling_save_failed()}
        </p>
      ) : null}
      {state === 'stopped' ? null : (
        <MinistrySchedulingMinutes
          ministryId={ministryId}
          prepMinutes={prepMinutes}
          wrapUpMinutes={wrapUpMinutes}
          canChange={canChangeMinutes}
        />
      )}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {m.ministry_module_volunteer_scheduling_stop_title()}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {end
                ? m.ministry_module_volunteer_scheduling_stop_description_until(
                    end,
                  )
                : m.ministry_module_volunteer_scheduling_stop_description()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={save.isPending}>
              {m.ministries_cancel()}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={save.isPending}
              onClick={() =>
                save.mutate(
                  { serving: false },
                  { onSettled: () => setConfirming(false) },
                )
              }
            >
              {save.isPending ? <Spinner /> : null}
              {m.ministry_module_volunteer_scheduling_stop_confirm()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
