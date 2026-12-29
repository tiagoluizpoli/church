import { m } from '@church/i18n/messages';
import { compareInstants, now, parseInstant, today } from '@lunalabs/time';
import { Link } from '@tanstack/react-router';
import { TriangleAlert } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { useCancelModuleTurnOff } from '@/features/core/church-settings/church-modules-queries';
import type { ModuleRowProps } from '@/features/core/church-settings/components/church-module-row.types';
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
import { formatInstantOf } from '@/shared/utils/church-time';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';

/** The server says why, in words for who asked (#1918). */
const TURN_OFF_NOT_CANCELLABLE = 'MODULE_TURN_OFF_AUTOMATIC';

export function ModuleRow({
  item,
  turnOnBlocked,
  seesBills,
  overdueBills,
  setupProgress,
  onFlip,
  onModulesChanged,
}: ModuleRowProps) {
  const { module, isOn, turningOff, listPriceReais, dataRetention } = item;
  const texts = MODULE_TEXTS[module];
  const isLocked = isOn && item.locked;
  // Fails closed, as the server does: no price, or a Bill overdue, no turning on.
  const cannotTurnOn = !isOn && (listPriceReais === null || turnOnBlocked);
  // Why the switch is greyed; the debt is named only to who may see bills.
  const refusal = !cannotTurnOn
    ? null
    : listPriceReais === null
      ? m.church_modules_no_price()
      : !seesBills
        ? m.church_modules_turn_on_ask_owner()
        : overdueBills !== undefined && overdueBills > 1
          ? m.church_modules_turn_on_pay_many()
          : m.church_modules_turn_on_pay_one();
  const offText = offDataText({ texts, dataRetention, cannotTurnOn });
  const deletedOn = dataRetention?.deletedOn;
  // Told the day its data goes: a warning, not a line of the row's text.
  const deletionComing = Boolean(dataRetention?.toldDeletionOn) && !deletedOn;
  // Billing asked it for a Module still locked, so nobody cancels it (spec #1552).
  const isAutomaticOff = turningOff?.kind === 'automatic';
  const { churchTimezone } = useTimezone();
  // Under a Courtesy the row says so beside its price, and never "teste".
  const courtesyText =
    turningOff || cannotTurnOn ? null : courtesyMeaning(item);
  // A first turn-on starts the Trial, so it is offered before the switch is used.
  const offersTrial = !isOn && !cannotTurnOn && item.trial === null;
  const trialText =
    turningOff || courtesyText
      ? null
      : offersTrial
        ? trialMeaning({
            item,
            timeZone: churchTimezone,
            proRatedCentavos: undefined,
            isMonthPaid: false,
          })
        : trialRunning({ item, timeZone: churchTimezone });
  const nextStep = nextStepText({ item, texts, setupProgress });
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
  const [isTooLate, setIsTooLate] = useState(false);
  const switchRef = useRef<HTMLElement>(null);
  const id = useId();

  const cancelTurnOff = () => {
    if (cancel.isPending) return;
    // This button leaves with the wait; the switch stays.
    switchRef.current?.focus();
    setIsTooLate(false);
    cancel.mutate(
      { module },
      {
        onSuccess: ({ isOn: staysOn }) => {
          if (staysOn) toast.success(texts.cancelled());
          else setIsTooLate(true);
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
        aria-describedby={`${id}-description ${id}-state ${id}-price ${id}-courtesy ${id}-refusal`}
        checked={isOn}
        // Not disabled, so it keeps the focus; while a turn-off waits only Cancelar cancels it.
        readOnly={cancel.isPending || turningOff !== null || cannotTurnOn}
        onCheckedChange={() => {
          setIsTooLate(false);
          onFlip();
        }}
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
            {/* Read-only first: it is so now, and a line below says the turn-off's day. */}
            {isLocked || turningOff ? (
              <Badge
                variant="outline"
                className="border-amber-600/40 bg-amber-500/8 text-amber-700 dark:text-amber-300"
              >
                {isLocked
                  ? m.church_modules_read_only()
                  : m.church_modules_turning_off()}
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
          {isOn && listPriceReais === null ? (
            <p className="font-medium">{m.church_modules_no_price()}</p>
          ) : null}
          {refusal ? (
            <p id={`${id}-refusal`} className="font-medium">
              {refusal}
            </p>
          ) : null}
          {isTooLate ? (
            <p className="font-medium">{texts.cancelTooLate()}</p>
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
          {!isOn && offText ? (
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
