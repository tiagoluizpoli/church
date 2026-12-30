import { m } from '@church/i18n/messages';
import { CalendarClock, Church, Receipt } from 'lucide-react';
import { useId, useRef } from 'react';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { TermsLink } from '@/features/core/church-settings/components/church-modules-terms';
import type {
  CannotChangeInput,
  ChurchSideProps,
  ModuleChangeWindowProps,
  PaymentSideProps,
  ShownWindow,
} from '@/features/core/church-settings/components/module-change-window.types';
import {
  courtesyMeaning,
  pricePerMonth,
  turnOffMeaning,
  turnOnMeaning,
} from '@/features/core/church-settings/components/module-state-meaning';
import { MODULE_TEXTS } from '@/features/core/church-settings/components/module-texts';
import { rangeText } from '@/shared/billing/member-range-text';
import { Fact } from '@/shared/components/fact';
import { ToneChip } from '@/shared/components/tone-chip';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatCalendarDateOnly } from '@/shared/utils/church-time';

/** Changed meanwhile, elsewhere: why there is nothing left to confirm. */
function cannotChange({
  change,
  item,
  turnOnBlocked,
  seesBills,
}: CannotChangeInput): string | null {
  if (item.isOn === change.isOn || item.turningOff) {
    return m.church_modules_already_changed();
  }
  if (!change.isOn) return null;
  if (item.listPriceReais === null) return m.church_modules_no_price();
  if (!turnOnBlocked) return null;
  return seesBills ? m.error_bill_overdue() : m.error_module_turn_on_blocked();
}

/** What comes back or goes away, with the Open Cycles whose Schedules people stop seeing. */
function ChurchSide({
  item: { module, isOn, dataRetention },
  openCycles,
  turnOnBlocked,
  seesBills,
  bills,
}: ChurchSideProps) {
  const texts = MODULE_TEXTS[module];
  if (!isOn) {
    const deletedOn = dataRetention?.deletedOn;
    return (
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
    );
  }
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
      {/* Whoever may see bills is told that turning off forgives none. */}
      {seesBills && turnOnBlocked ? (
        <li>
          {bills && bills.overdue > 1
            ? m.church_modules_turn_off_still_owed_many()
            : m.church_modules_turn_off_still_owed()}
        </li>
      ) : null}
      {bills && bills.open > 0 ? (
        <li>
          {bills.open === 1
            ? m.church_modules_turn_off_still_open()
            : m.church_modules_turn_off_still_open_many()}
        </li>
      ) : null}
    </ul>
  );
}

function PaymentSide({
  item,
  memberRange,
  seesBills,
  payment,
  billId,
}: PaymentSideProps) {
  const { churchTimezone } = useTimezone();
  const { isOn, listPriceReais } = item;
  const starts = isOn
    ? null
    : (courtesyMeaning(item) ??
      turnOnMeaning({
        item,
        timeZone: churchTimezone,
        proRatedCentavos: payment?.proRatedCentavos,
      }));
  return (
    <div className="space-y-3">
      <dl className="space-y-3">
        {listPriceReais === null ? null : (
          <Fact term={m.church_modules_window_price()}>
            {m.church_modules_window_price_value({
              price: pricePerMonth({ priceReais: listPriceReais }),
              range: rangeText(memberRange),
            })}
          </Fact>
        )}
        {starts ? (
          <Fact term={m.church_modules_window_starts()}>{starts}</Fact>
        ) : null}
        {seesBills ? null : (
          <Fact term={m.church_modules_window_bills()}>
            {m.church_modules_window_bills_value()}
          </Fact>
        )}
      </dl>
      {payment ? <div id={billId}>{payment.facts}</div> : null}
    </div>
  );
}

/**
 * Asked by a switch before anything changes: what it does to the Church beside
 * what it does to the payment. Only its Confirm saves.
 */
export function ModuleChangeWindow({
  asked: { change, isOpen },
  item,
  memberRange,
  openCycles,
  terms,
  turnOnBlocked,
  seesBills,
  bills,
  payment,
  save,
  isAccepting,
  onAccepting,
  onConfirm,
  onClose,
}: ModuleChangeWindowProps) {
  const id = useId();
  const { churchTimezone } = useTimezone();
  const texts = MODULE_TEXTS[item.module];
  const problem = cannotChange({ change, item, turnOnBlocked, seesBills });
  // A paid Module turns on only with the Terms accepted, before or now.
  const needsTerms = change.isOn && terms !== null && !terms.isAccepted;
  const waitsForTerms = needsTerms && !(terms.mayAccept && isAccepting);
  const waitsForBill = payment !== null && !payment.isReady;
  const waits = waitsForTerms || waitsForBill || save.isPending;

  const body = problem ? (
    <p role="alert" className="text-pretty font-medium text-sm">
      {problem}
    </p>
  ) : (
    <div className="grid gap-4 text-sm md:grid-cols-2">
      {/* First of all, so nobody confirms on a small screen without having seen it. */}
      {change.isOn ? null : (
        <div className="surface-subtle flex items-center gap-3 p-4 md:col-span-2">
          <ToneChip icon={CalendarClock} tone="notice" />
          <dl>
            <Fact term={m.church_modules_window_stops()}>
              {turnOffMeaning({
                item,
                timeZone: churchTimezone,
                isMonthPaid: bills?.isMonthPaid ?? false,
              })}
            </Fact>
          </dl>
        </div>
      )}
      <section
        aria-labelledby={`${id}-church`}
        className="surface-subtle space-y-3 p-4"
      >
        <div className="flex items-center gap-3">
          <ToneChip icon={Church} tone="serve" />
          <h3 id={`${id}-church`} className="font-semibold text-sm">
            {m.church_modules_window_church()}
          </h3>
        </div>
        <ChurchSide
          item={item}
          openCycles={openCycles}
          turnOnBlocked={turnOnBlocked}
          seesBills={seesBills}
          bills={bills}
        />
      </section>
      <section
        aria-labelledby={`${id}-payment`}
        className="surface-subtle space-y-3 p-4"
      >
        <div className="flex items-center gap-3">
          <ToneChip icon={Receipt} tone="time" />
          <h3 id={`${id}-payment`} className="font-semibold text-sm">
            {m.church_modules_window_payment()}
          </h3>
        </div>
        <PaymentSide
          item={item}
          memberRange={memberRange}
          seesBills={seesBills}
          payment={payment}
          billId={`${id}-bill`}
        />
      </section>
      {needsTerms ? (
        <div className="border-t pt-4 md:col-span-2">
          {terms.mayAccept ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Label
                id={`${id}-terms`}
                className="flex min-h-11 items-center gap-3 font-medium text-sm md:min-h-0"
              >
                <Checkbox
                  checked={isAccepting}
                  onCheckedChange={(checked) => onAccepting(checked === true)}
                />
                {m.church_modules_terms_accept({ version: terms.version })}
              </Label>
              <TermsLink version={terms.version} />
            </div>
          ) : (
            <p id={`${id}-terms`} className="font-medium">
              {m.church_modules_terms_owner_needed()}
            </p>
          )}
        </div>
      ) : null}
      {save.isError ? (
        <p role="alert" className="text-destructive md:col-span-2">
          {m.church_modules_save_failed()}
        </p>
      ) : null}
    </div>
  );

  const footer = (
    <>
      <Button
        type="button"
        variant="outline"
        className="max-md:min-h-11"
        disabled={save.isPending}
        onClick={onClose}
      >
        {problem ? m.shell_close() : m.church_modules_window_cancel()}
      </Button>
      {problem ? null : (
        <Button
          type="button"
          variant={change.isOn ? 'default' : 'destructive'}
          // Not disabled, so who reaches it hears why it waits.
          aria-disabled={waits}
          aria-describedby={
            [
              waitsForTerms ? `${id}-terms` : null,
              waitsForBill ? `${id}-bill` : null,
            ]
              .filter(Boolean)
              .join(' ') || undefined
          }
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50 max-md:min-h-11"
          onClick={() => {
            if (!waits) onConfirm();
          }}
        >
          {save.isPending ? <Spinner /> : null}
          {save.isPending
            ? m.church_modules_saving()
            : change.isOn
              ? m.church_modules_window_turn_on()
              : m.church_modules_window_turn_off()}
        </Button>
      )}
    </>
  );

  // Once saved the Module is already the other way round: the window leaves as it was read.
  const shown = useRef<ShownWindow>(null);
  if (isOpen && !(save.isSuccess && shown.current?.change === change)) {
    shown.current = { change, body, footer };
  }

  return (
    <ResponsiveFormSurface
      open={isOpen}
      medium
      closeDisabled={save.isPending}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={change.isOn ? texts.turnOnTitle() : texts.turnOffTitle()}
      description={m.church_modules_window_scope()}
      data-testid="module-change-window"
      footer={shown.current?.footer}
    >
      {shown.current?.body}
    </ResponsiveFormSurface>
  );
}
