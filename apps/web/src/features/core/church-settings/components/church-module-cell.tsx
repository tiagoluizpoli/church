import { m } from '@church/i18n/messages';
import {
  addMilliseconds,
  compareInstants,
  now,
  parseInstant,
  today,
} from '@lunalabs/time';
import { Link } from '@tanstack/react-router';
import { TriangleAlert } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { RowViewAction } from '@/components/row-actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { useCancelModuleTurnOff } from '@/features/core/church-settings/church-modules-queries';
import type { ModuleCellProps } from '@/features/core/church-settings/components/church-module-cell.types';
import { ModuleDetailsWindow } from '@/features/core/church-settings/components/module-details-window';
import { ModuleResults } from '@/features/core/church-settings/components/module-results';
import {
  dayAndMonth,
  isInTrial,
  nextStepText,
  offDataLine,
  paymentNow,
  waitingText,
} from '@/features/core/church-settings/components/module-state-meaning';
import { MODULE_TEXTS } from '@/features/core/church-settings/components/module-texts';
import { cn } from '@/lib/utils';
import { ToneChip } from '@/shared/components/tone-chip';
import { useMayTurnModulesOn } from '@/shared/hooks/use-may-turn-modules-on';
import { useTimezone } from '@/shared/hooks/use-timezone';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';

/** This many Modules make two even rows, not three and one. */
const TWO_BY_TWO = 4;

/** The server says why, in words for who asked (#1918). */
const TURN_OFF_NOT_CANCELLABLE = 'MODULE_TURN_OFF_AUTOMATIC';

/**
 * One paid Module in the grid: what it is, what the person has to know or do,
 * what it gives while there is room, and what it costs at the foot. The switch
 * only asks; the eye opens the rest.
 */
export function ModuleCell({
  item,
  count,
  memberRange,
  reasonId,
  turnOnBlocked,
  seesBills,
  overdueBills,
  setupProgress,
  onFlip,
  onModulesChanged,
}: ModuleCellProps) {
  const { module, isOn, turningOff, listPriceReais, dataRetention } = item;
  const texts = MODULE_TEXTS[module];
  const isLocked = isOn && item.locked;
  // Fails closed, as the server does: no price, or a Bill overdue, no turning on.
  const cannotTurnOn = !isOn && (listPriceReais === null || turnOnBlocked);
  // Why the switch is greyed; the debt is named only to who may see bills.
  const refusal =
    listPriceReais === null
      ? m.church_modules_no_price()
      : !cannotTurnOn
        ? null
        : !seesBills
          ? m.church_modules_turn_on_ask_owner()
          : overdueBills !== undefined && overdueBills > 1
            ? m.church_modules_turn_on_pay_many()
            : m.church_modules_turn_on_pay_one();
  const { churchTimezone } = useTimezone();
  const appliesNotBefore =
    turningOff && parseInstant({ value: turningOff.appliesNotBefore });
  // Its last day on, while it waits for the month's end; past it only a running
  // block holds it.
  const lastDayOn =
    appliesNotBefore &&
    compareInstants({ left: appliesNotBefore, right: now() }) > 0
      ? dayAndMonth(
          today({
            instant: addMilliseconds({
              instant: appliesNotBefore,
              milliseconds: -1,
            }),
            timeZone: churchTimezone,
          }),
        )
      : null;
  const payment = paymentNow({
    item,
    cannotTurnOn,
    stops: !turningOff
      ? null
      : lastDayOn
        ? (isLocked
            ? m.church_modules_pay_stops_after
            : m.church_modules_pay_works_until)({ date: lastDayOn })
        : m.church_modules_pay_stops_after_event(),
    timeZone: churchTimezone,
  });
  // Its day goes with the payment; with no price there is none to go with.
  const waiting = payment
    ? null
    : waitingText({ item, texts, lastDayOn, timeZone: churchTimezone });
  // Under a Courtesy nothing is said of the Trial.
  const isOnTrial =
    !item.free && isInTrial({ trial: item.trial, timeZone: churchTimezone });
  const nextStep = nextStepText({ item, texts, setupProgress });
  const offData = isOn ? null : offDataLine({ dataRetention, cannotTurnOn });
  const mayChange = useMayTurnModulesOn();
  // Billing asked an automatic one for a Module still locked, so nobody cancels it (spec #1552).
  const isAsked = turningOff !== null && turningOff.kind !== 'automatic';
  // Due at the month's end with a Bill overdue: the server refuses a cancel until it is paid.
  const isHeldByBill =
    isAsked &&
    (item.locked || item.lockWaiting) &&
    lastDayOn === null &&
    turningOff.appliesNotBefore !== turningOff.requestedAt;
  // Why no button cancels it; the debt is named only to who may see bills.
  const notCancellable = isHeldByBill
    ? seesBills
      ? m.error_module_turn_off_held_billing()
      : m.error_module_turn_off_held()
    : turningOff?.kind === 'automatic'
      ? seesBills
        ? m.error_module_turn_off_automatic_billing()
        : m.error_module_turn_off_automatic()
      : null;
  const cancel = useCancelModuleTurnOff({ onModulesChanged });
  const [isTooLate, setIsTooLate] = useState(false);
  const [isDetailed, setIsDetailed] = useState(false);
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
      className={cn(
        'grow border-s border-t p-4 text-sm md:px-5',
        // Three to a row at most, by the room there is; four go two by two.
        count === TWO_BY_TWO
          ? 'basis-[max(17rem,40%)]'
          : 'basis-[max(17rem,30%)]',
      )}
    >
      <div className="flex h-full flex-col gap-3">
        <div className="flex items-start gap-3">
          <ToneChip icon={texts.icon} tone={texts.tone} className="size-9!" />
          <div className="flex min-h-9 min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
            <h3 id={`${id}-name`}>
              <Label
                htmlFor={`${id}-switch`}
                className="font-semibold text-sm leading-6"
              >
                {texts.name()}
              </Label>
            </h3>
            <span id={`${id}-state`} aria-live="polite" className="inline-flex">
              {/* Read-only first: it is so now, and the turn-off's day is beside the price. */}
              {isLocked || turningOff ? (
                <Badge
                  variant="outline"
                  className="border-amber-600/40 bg-amber-500/8 text-amber-800 dark:text-amber-300"
                >
                  {isLocked
                    ? m.church_modules_read_only()
                    : m.church_modules_turning_off()}
                </Badge>
              ) : isOn ? (
                <Badge className="bg-primary/12 text-foreground">
                  {isOnTrial ? m.church_modules_in_trial() : texts.on()}
                </Badge>
              ) : (
                <Badge variant="outline">{texts.off()}</Badge>
              )}
            </span>
          </div>
          <div className="flex min-h-9 items-center gap-1.5">
            <RowViewAction
              label={m.row_actions_view_label({ name: texts.name() })}
              render={
                <button type="button" onClick={() => setIsDetailed(true)} />
              }
            />
            <Switch
              ref={switchRef}
              id={`${id}-switch`}
              aria-describedby={`${id}-description ${id}-state ${id}-payment ${reasonId} ${id}-refusal`}
              checked={isOn}
              // Not disabled, so it keeps the focus; a turn-off that waits is only cancelled by its button.
              readOnly={turningOff !== null || cannotTurnOn}
              onCheckedChange={() => {
                setIsTooLate(false);
                onFlip();
              }}
              className="data-readonly:cursor-not-allowed data-readonly:opacity-50"
            />
          </div>
        </div>
        <p
          id={`${id}-description`}
          className="text-pretty text-muted-foreground"
        >
          {texts.description()}
        </p>
        <div aria-live="polite" className="space-y-1 text-pretty empty:hidden">
          {refusal ? (
            <p id={`${id}-refusal`} className="font-medium">
              {refusal}
            </p>
          ) : null}
          {waiting ? <p>{waiting}</p> : null}
          {isTooLate ? (
            <p className="font-medium">{texts.cancelTooLate()}</p>
          ) : null}
          {notCancellable && mayChange ? <p>{notCancellable}</p> : null}
          {nextStep ? (
            <p>
              {nextStep}{' '}
              <Link
                to="/app"
                hash="home-setup"
                className="font-medium text-primary underline underline-offset-4 max-md:relative max-md:after:absolute max-md:after:inset-x-0 max-md:after:-inset-y-3.5"
              >
                {m.church_modules_next_link()}
              </Link>
            </p>
          ) : null}
          {offData ? (
            <p
              className={cn(
                offData.isWarning
                  ? 'flex items-start gap-2 text-amber-800 dark:text-amber-200'
                  : 'text-muted-foreground',
              )}
            >
              {offData.isWarning ? (
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              ) : null}
              {offData.text}
            </p>
          ) : null}
        </div>
        <ModuleResults item={item} count={count} />
        {payment ? (
          <p
            id={`${id}-payment`}
            className="mt-auto flex flex-wrap items-baseline justify-between gap-x-4 border-t pt-3 tabular-nums"
          >
            <span className="font-semibold">
              {payment.today}
              {payment.later ? <span className="sr-only">,</span> : null}
            </span>{' '}
            {payment.later ? (
              <span className="text-muted-foreground">{payment.later}</span>
            ) : null}
          </p>
        ) : null}
        {isAsked && !isHeldByBill && mayChange ? (
          <div className="space-y-1">
            <Button
              type="button"
              variant="outline"
              className="max-md:min-h-11"
              disabled={cancel.isPending}
              onClick={cancelTurnOff}
            >
              {cancel.isPending ? <Spinner /> : null}
              {m.church_modules_cancel_turn_off()}
            </Button>
            {cancel.isError ? (
              <p role="alert" className="text-destructive">
                {requestErrorCode({ error: cancel.error }) ===
                TURN_OFF_NOT_CANCELLABLE
                  ? requestErrorMessage(cancel.error)
                  : m.church_modules_cancel_failed()}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <ModuleDetailsWindow
        isOpen={isDetailed}
        onClose={() => setIsDetailed(false)}
        item={item}
        memberRange={memberRange}
        payment={payment}
        lastDayOn={lastDayOn}
        cannotTurnOn={cannotTurnOn}
        seesBills={seesBills}
      />
    </li>
  );
}
