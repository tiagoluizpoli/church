import { m } from '@church/i18n/messages';
import { compareInstants, now, parseInstant, today } from '@lunalabs/time';
import { Link } from '@tanstack/react-router';
import { TriangleAlert } from 'lucide-react';
import { useId, useRef } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { useCancelModuleTurnOff } from '@/features/core/church-settings/church-modules-queries';
import type {
  ModuleRowProps,
  TurnOffMeaningProps,
} from '@/features/core/church-settings/components/church-module-row.types';
import {
  courtesyMeaning,
  dayAndMonth,
  nextStepText,
  offDataText,
  pricePerMonth,
  trialMeaning,
  trialRunning,
} from '@/features/core/church-settings/components/module-state-meaning';
import { MODULE_TEXTS } from '@/features/core/church-settings/components/module-texts';
import { useTimezone } from '@/shared/hooks/use-timezone';
import {
  formatCalendarDateOnly,
  formatInstantOf,
} from '@/shared/utils/church-time';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';

/** The server says why, in words for who asked (#1918). */
const TURN_OFF_NOT_CANCELLABLE = 'MODULE_TURN_OFF_AUTOMATIC';

/** What goes and what stays, with the Open Cycles whose Schedules people stop seeing. */
function TurnOffMeaning({
  texts,
  dataRetention,
  openCycles,
  owesBill,
}: TurnOffMeaningProps) {
  return (
    <ul className="list-disc space-y-1 ps-5">
      <li>{m.church_modules_scheduling_turn_off_everyone()}</li>
      <li>
        {m.church_modules_scheduling_turn_off_kept()}
        {dataRetention
          ? ` ${texts.turnOffRetention({ months: dataRetention.periodMonths })}`
          : null}
      </li>
      {openCycles.length > 0 ? (
        <li>
          {openCycles.length === 1
            ? m.church_modules_scheduling_turn_off_cycle_one()
            : m.church_modules_scheduling_turn_off_cycles()}
          <ul className="mt-1 space-y-1">
            {openCycles.map(({ name, endDate }) => (
              <li key={`${name}-${endDate}`} className="break-words">
                {m.church_modules_cycle({
                  name,
                  date: formatCalendarDateOnly({ value: endDate }),
                })}
              </li>
            ))}
          </ul>
        </li>
      ) : null}
      {owesBill ? <li>{m.church_modules_turn_off_still_owed()}</li> : null}
    </ul>
  );
}

export function ModuleRow({
  item,
  openCycles,
  isUnsaved: unsaved,
  isSaving,
  notice,
  proRatedCentavos,
  onFlip,
  onNotice,
  turnOnBlocked,
  seesBills,
  setupProgress,
  onModulesChanged,
}: ModuleRowProps) {
  const { module, isOn, turningOff, listPriceReais, dataRetention } = item;
  const texts = MODULE_TEXTS[module];
  // Fails closed, as the server does: no price, or a Bill overdue, no turning on.
  const cannotTurnOn = !isOn && (listPriceReais === null || turnOnBlocked);
  const offText = offDataText({ texts, dataRetention, cannotTurnOn });
  const deletedOn = dataRetention?.deletedOn;
  // Told the day its data goes: a warning, not a line of the row's text.
  const deletionComing = Boolean(dataRetention?.toldDeletionOn) && !deletedOn;
  // Billing asked it for a Module still locked, so nobody cancels it (spec #1552).
  const isAutomaticOff = turningOff?.kind === 'automatic';
  const { churchTimezone } = useTimezone();
  // Under a Courtesy the off row says so before the flip, and never "teste".
  const courtesyText = isOn || cannotTurnOn ? null : courtesyMeaning(item);
  // A first turn-on starts the Trial, so it is offered before the flip too.
  const offersTrial = !isOn && !cannotTurnOn && item.trial === null;
  const flipText =
    (unsaved || offersTrial) && !courtesyText
      ? trialMeaning({
          item,
          timeZone: churchTimezone,
          proRatedCentavos,
          owes: turnOnBlocked,
        })
      : null;
  // Said once: the next Bill beside the list tells it to who may see bills.
  const runningText =
    unsaved || turningOff || seesBills
      ? null
      : trialRunning({ item, timeZone: churchTimezone });
  const trialText = flipText ?? runningText;
  const nextStep = unsaved
    ? null
    : nextStepText({ item, texts, setupProgress });
  const appliesNotBefore =
    turningOff && parseInstant({ value: turningOff.appliesNotBefore });
  // The day it turns off, while it waits for the month's end; past it only a
  // running block holds it.
  const turnsOffOn =
    appliesNotBefore &&
    compareInstants({ left: appliesNotBefore, right: now() }) > 0
      ? dayAndMonth(
          today({ instant: appliesNotBefore, timeZone: churchTimezone }),
        )
      : null;
  const cancel = useCancelModuleTurnOff({ onModulesChanged });
  const switchRef = useRef<HTMLElement>(null);
  const id = useId();

  const cancelTurnOff = () => {
    if (cancel.isPending) return;
    // This button leaves with the wait; the switch stays.
    switchRef.current?.focus();
    onNotice(undefined);
    cancel.mutate(
      { module },
      {
        onSuccess: ({ isOn: staysOn }) => {
          if (staysOn) toast.success(texts.cancelled());
          else onNotice('cancel-too-late');
        },
      },
    );
  };

  return (
    <li
      aria-labelledby={`${id}-name`}
      className="flex items-start gap-4 py-4 first:pt-0 last:pb-0"
    >
      <Switch
        ref={switchRef}
        id={`${id}-switch`}
        aria-describedby={`${id}-description ${id}-state ${id}-price ${id}-courtesy`}
        checked={unsaved ? !isOn : isOn}
        // Not disabled, so it keeps the focus; while a turn-off waits only Cancelar cancels it.
        readOnly={
          isSaving || cancel.isPending || turningOff !== null || cannotTurnOn
        }
        onCheckedChange={onFlip}
        className="data-readonly:cursor-not-allowed data-readonly:opacity-50"
      />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-h-6 flex-wrap items-center gap-2">
          <Label
            id={`${id}-name`}
            htmlFor={`${id}-switch`}
            className="font-semibold text-base"
          >
            {texts.name()}
          </Label>
          <span
            id={`${id}-state`}
            aria-live="polite"
            className="inline-flex empty:hidden"
          >
            {unsaved ? (
              <Badge variant="secondary">{m.church_modules_unsaved()}</Badge>
            ) : turningOff ? (
              <Badge
                variant="outline"
                className="border-amber-600/40 bg-amber-500/8 text-amber-700 dark:text-amber-300"
              >
                {m.church_modules_turning_off()}
              </Badge>
            ) : isOn ? null : (
              <Badge variant="outline">{m.church_modules_off()}</Badge>
            )}
          </span>
          <span
            id={`${id}-price`}
            className="ms-auto font-medium text-sm tabular-nums"
          >
            {listPriceReais === null
              ? null
              : pricePerMonth({ priceReais: listPriceReais })}
          </span>
        </div>
        <p
          id={`${id}-description`}
          className="text-pretty text-muted-foreground text-sm"
        >
          {texts.description()}
        </p>
        <div
          aria-live="polite"
          className="max-w-[72ch] space-y-1 text-pretty pt-1 text-sm empty:hidden"
        >
          {listPriceReais === null ? (
            <p className="font-medium">{m.church_modules_no_price()}</p>
          ) : null}
          {notice ? (
            <p className="font-medium">
              {notice === 'cancel-too-late'
                ? texts.cancelTooLate()
                : m.church_modules_already_changed()}
            </p>
          ) : null}
          {courtesyText ? (
            <p id={`${id}-courtesy`} className="font-medium">
              {courtesyText}
            </p>
          ) : null}
          {trialText ? <p className="font-medium">{trialText}</p> : null}
          {nextStep ? (
            <p>
              {nextStep}{' '}
              <Link
                to="/app"
                hash="home-setup"
                className="font-medium text-primary underline underline-offset-4 max-md:inline-block max-md:py-3"
              >
                {m.church_modules_next_link()}
              </Link>
            </p>
          ) : null}
          {unsaved && isOn ? (
            <TurnOffMeaning
              texts={texts}
              dataRetention={dataRetention}
              openCycles={openCycles}
              owesBill={seesBills && turnOnBlocked}
            />
          ) : null}
          {unsaved && !isOn ? (
            <ul className="list-disc space-y-1 ps-5">
              <li>{texts.turnOnEveryone()}</li>
              <li>
                {deletedOn
                  ? texts.turnOnDeleted({
                      day: formatCalendarDateOnly({ value: deletedOn }),
                    })
                  : dataRetention
                    ? texts.turnOnKept()
                    : texts.turnOnFirst()}
              </li>
            </ul>
          ) : null}
          {turningOff ? (
            <p>
              {turnsOffOn
                ? (item.locked
                    ? m.church_modules_month_end_waiting_locked
                    : m.church_modules_month_end_waiting)({ date: turnsOffOn })
                : (isAutomaticOff ? texts.automaticWaiting : texts.waiting)({
                    time: formatInstantOf({
                      value: turningOff.latestAt,
                      timeZone: churchTimezone,
                    }),
                  })}
            </p>
          ) : null}
          {!isOn && !unsaved && offText ? (
            deletionComing ? (
              <Alert
                role="status"
                className="border-amber-500/30 bg-amber-500/8 text-amber-800 dark:text-amber-200"
              >
                <TriangleAlert aria-hidden />
                <AlertDescription className="text-amber-800/90 text-sm dark:text-amber-200/90">
                  {offText}
                </AlertDescription>
              </Alert>
            ) : (
              <p>{offText}</p>
            )
          ) : null}
        </div>
        {turningOff && !isAutomaticOff ? (
          <Button
            type="button"
            variant="outline"
            className="mt-2 max-md:min-h-11"
            disabled={cancel.isPending}
            onClick={cancelTurnOff}
          >
            {cancel.isPending ? <Spinner /> : null}
            {m.church_modules_cancel_turn_off()}
          </Button>
        ) : null}
        {cancel.isError && turningOff ? (
          <p role="alert" className="text-destructive text-sm">
            {requestErrorCode({ error: cancel.error }) ===
            TURN_OFF_NOT_CANCELLABLE
              ? requestErrorMessage(cancel.error)
              : m.church_modules_cancel_failed()}
          </p>
        ) : null}
      </div>
    </li>
  );
}
