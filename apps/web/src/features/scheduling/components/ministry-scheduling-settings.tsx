import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatCalendarDay, parseInstant, today } from '@lunalabs/time';
import { Link, useLocation } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState } from 'react';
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
import { Button, buttonVariants } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { EventGroupsEditor } from '@/features/scheduling/components/event-groups-editor';
import { MinistrySchedulingMinutes } from '@/features/scheduling/components/ministry-scheduling-minutes';
import type {
  MinistrySchedulingSettingsProps,
  SchedulingSectionsProps,
  SchedulingUseProps,
  StopEnd,
  StopEndInput,
} from '@/features/scheduling/components/ministry-scheduling-settings.types';
import { UsualSetupList } from '@/features/scheduling/components/usual-setup/usual-setup-list';
import { useUsualSetup } from '@/features/scheduling/components/usual-setup/usual-setup-queries';
import {
  useMinistryScheduling,
  useSaveMinistryServing,
} from '@/features/scheduling/hooks/use-ministry-scheduling';
import { useSeesSchedulingSwitch } from '@/features/scheduling/hooks/use-sees-scheduling-switch';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { FallbackPanel } from '@/shared/components/full-screen-fallback';
import { LeaveGuard } from '@/shared/components/leave-guard';
import { MinistrySettingsHeading } from '@/shared/components/ministry-settings-surface';
import { RetryAlert } from '@/shared/components/retry-alert';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { useEventGroups } from '@/shared/queries/ministry-queries';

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

/**
 * The title, and whether the Ministry uses Scheduling: a switch saved at once
 * (only a stop that has to wait asks first), for who may change it. While it
 * stops, the last day and the way to cancel take the switch's place.
 */
function SchedulingUse({
  ministryId,
  scheduling,
  hasDraft,
}: SchedulingUseProps) {
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const canSwitch = access.can({
    permission: 'scheduling:ministry-settings.change',
    record: { churchId, ministryId },
  });
  const seesSwitch = useSeesSchedulingSwitch({ ministryId });
  const save = useSaveMinistryServing({ ministryId });
  const [confirming, setConfirming] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const switchRef = useRef<HTMLElement>(null);
  const cancelStopRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const switchId = useId();
  const labelId = useId();
  const scopeId = useId();
  const { churchTimezone } = useTimezone();
  const { state, stopWouldWait, stopWouldEndAfter, stoppingAfter } = scheduling;
  // The same answer before and after the stop, so the dialog keeps its text as it closes.
  const endsAfter = stoppingAfter ?? stopWouldEndAfter;
  const end = endsAfter
    ? stopEnd({ after: endsAfter, timeZone: churchTimezone })
    : null;
  const isStopping = state === 'stopping';
  // The switch answers at once; a failed save puts it back.
  const isOn = save.isPending ? save.variables.serving : state === 'serving';

  // The switch and the way back replace each other: the focus goes to the one that is there now.
  const wasStopping = useRef(isStopping);
  useEffect(() => {
    if (wasStopping.current !== isStopping && save.isSuccess)
      (isStopping ? cancelStopRef : switchRef).current?.focus();
    wasStopping.current = isStopping;
  }, [isStopping, save.isSuccess]);

  const change = (serving: boolean) => {
    if (save.isPending) return;
    if (!serving && stopWouldWait) {
      setConfirming(true);
      return;
    }
    // Stopped at once, the sections and what was typed in them are gone.
    if (!serving && hasDraft) {
      setConfirmingDiscard(true);
      return;
    }
    save.mutate({ serving });
  };

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex @xl:flex-row flex-col @xl:items-center justify-between gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <MinistrySettingsHeading
            id={headingId}
            name={m.ministry_module_volunteer_scheduling_name()}
          />
          <span aria-live="polite" className="inline-flex empty:hidden">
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
        {seesSwitch && !isStopping ? (
          <label
            htmlFor={switchId}
            className="flex min-h-11 cursor-pointer items-center justify-between gap-4"
          >
            <span>
              <span id={labelId} className="block font-medium text-sm">
                {m.ministry_module_use_here()}
              </span>
              <span
                id={scopeId}
                className="block text-muted-foreground text-xs"
              >
                {m.ministry_module_use_here_scope()}
              </span>
            </span>
            <Switch
              ref={switchRef}
              id={switchId}
              // Not the whole label: its second line is the description.
              aria-labelledby={`${labelId} ${headingId}`}
              aria-describedby={scopeId}
              checked={isOn}
              disabled={!canSwitch}
              onCheckedChange={change}
            />
          </label>
        ) : null}
      </div>
      {/* Announced: a stop confirmed after its day changed says the new one here. */}
      <div aria-live="polite" className="empty:hidden">
        {isStopping ? (
          <p className="max-w-[72ch] text-sm">
            {end ? (
              <span className="font-medium">
                {m.ministry_module_stopping_until(end)}{' '}
              </span>
            ) : null}
            {m.usual_setup_stopping_description()}
          </p>
        ) : null}
      </div>
      {isStopping && canSwitch ? (
        <Button
          ref={cancelStopRef}
          type="button"
          variant="outline"
          // aria-disabled (not disabled): it takes the focus as the stop is saved.
          className="aria-disabled:opacity-50 max-md:min-h-11"
          aria-disabled={save.isPending || undefined}
          onClick={() => change(true)}
        >
          {m.ministry_module_cancel_stop()}
        </Button>
      ) : null}
      {state === 'stopped' ? (
        <p className="max-w-[72ch] text-sm">
          {m.ministry_module_volunteer_scheduling_stopped()}{' '}
          {m.ministry_module_volunteer_scheduling_turn_on_hint()}
        </p>
      ) : null}
      {save.isError ? (
        <p role="alert" className="text-destructive text-sm">
          {m.ministry_module_volunteer_scheduling_save_failed()}
        </p>
      ) : null}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent
          // A confirmed stop takes the switch away; the way to cancel it is there instead.
          finalFocus={() => cancelStopRef.current ?? switchRef.current}
        >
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
              variant="destructive"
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
      <AlertDialog open={confirmingDiscard} onOpenChange={setConfirmingDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {m.ministry_module_volunteer_scheduling_off_draft_title()}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {m.ministry_module_volunteer_scheduling_draft_lost()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.leave_guard_stay()}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmingDiscard(false);
                save.mutate({ serving: false });
              }}
            >
              {m.ministry_module_volunteer_scheduling_off_draft_confirm()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** Everything of Volunteer Scheduling on one Ministry: whether it is used, when the Ministry serves, the minutes around it and the exported Schedule. */
export function MinistrySchedulingSettings({
  ministryId,
  cycleId,
}: MinistrySchedulingSettingsProps) {
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const canChangeMinutes = access.can({
    permission: 'scheduling:ministry-minutes.change',
    record: { churchId, ministryId },
  });
  const seesSwitch = useSeesSchedulingSwitch({ ministryId });
  const scheduling = useMinistryScheduling({ ministryId });
  const headingId = useId();
  const [hasMinutesDraft, setHasMinutesDraft] = useState(false);
  const [hasGroupsDraft, setHasGroupsDraft] = useState(false);
  const hasDraft = hasMinutesDraft || hasGroupsDraft;

  if (scheduling.isPending) {
    return (
      <Pending
        label={m.ministry_module_volunteer_scheduling_name()}
        className="space-y-5"
      >
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-48 w-full" />
      </Pending>
    );
  }
  if (!scheduling.data) {
    return (
      <>
        <MinistrySettingsHeading
          id={headingId}
          name={m.ministry_module_volunteer_scheduling_name()}
        />
        <RetryAlert
          testId="ministry-scheduling-error"
          message={m.ministry_module_volunteer_scheduling_load_failed()}
          onRetry={() => scheduling.refetch()}
        />
      </>
    );
  }

  const { state, prepMinutes, wrapUpMinutes } = scheduling.data;
  if (state === 'stopped' && !seesSwitch) {
    return (
      <FallbackPanel
        headingLevel={2}
        title={m.ministry_module_volunteer_scheduling_not_used_title()}
        description={m.ministry_module_volunteer_scheduling_not_used_description()}
      >
        <Link
          to="/app/ministries/$ministryId/operational"
          params={{ ministryId }}
          className={buttonVariants({ className: 'min-h-11' })}
        >
          {m.ministry_module_open_ministry()}
        </Link>
      </FallbackPanel>
    );
  }
  return (
    <>
      <SchedulingUse
        ministryId={ministryId}
        scheduling={scheduling.data}
        hasDraft={hasDraft}
      />
      <LeaveGuard
        shouldBlock={() => hasDraft}
        description={m.ministry_module_volunteer_scheduling_draft_lost()}
      />
      {state === 'stopped' ? null : (
        <SchedulingSections
          ministryId={ministryId}
          cycleId={cycleId}
          prepMinutes={prepMinutes}
          wrapUpMinutes={wrapUpMinutes}
          canChange={canChangeMinutes}
          onMinutesDraftChange={setHasMinutesDraft}
          onGroupsDraftChange={setHasGroupsDraft}
        />
      )}
    </>
  );
}

function SchedulingSections({
  ministryId,
  cycleId,
  onMinutesDraftChange,
  onGroupsDraftChange,
  ...minutes
}: SchedulingSectionsProps) {
  const { hash } = useLocation();
  // Read here, not in a child: the sections below are then drawn in the same pass.
  const setup = useUsualSetup({ ministryId });
  const groups = useEventGroups({ ministryId });
  const settled = !setup.isPending && !groups.isPending;
  // A link to the exported Schedule lands there once what sits above it has its height.
  useEffect(() => {
    if (hash === 'export' && settled)
      document.getElementById('export')?.scrollIntoView();
  }, [hash, settled]);
  return (
    <div className="grid @3xl:grid-cols-[minmax(0,1fr)_18rem] @5xl:grid-cols-[minmax(0,1fr)_24rem] items-start gap-x-8 gap-y-6 border-t pt-5">
      <UsualSetupList ministryId={ministryId} />
      <div className="grid min-w-0 @3xl:grid-cols-1 @md:grid-cols-2 items-start gap-x-8 gap-y-6">
        <MinistrySchedulingMinutes
          ministryId={ministryId}
          onDraftChange={onMinutesDraftChange}
          {...minutes}
        />
        <div id="export" className="min-w-0 scroll-mt-20">
          <EventGroupsEditor
            ministryId={ministryId}
            cycleId={cycleId}
            onDraftChange={onGroupsDraftChange}
          />
        </div>
      </div>
    </div>
  );
}
