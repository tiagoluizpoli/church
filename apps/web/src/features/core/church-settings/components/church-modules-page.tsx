import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  addCalendarDays,
  addCalendarMonths,
  type CalendarDay,
  compareCalendarDays,
  compareInstants,
  formatCalendarDay,
  formatDayAndMonth,
  now,
  parseCalendarDay,
  parseInstant,
  today,
} from '@lunalabs/time';
import { Link } from '@tanstack/react-router';
import { CalendarClock, Check, FileText } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import {
  useAccessFollowsModules,
  useCancelModuleTurnOff,
  useChurchModules,
  useSaveChurchModules,
} from '@/features/core/church-settings/church-modules-queries';
import type {
  AnnouncedTermsLineProps,
  ChurchModule,
  ChurchModulesPageProps,
  IsUnsavedInput,
  ModuleNotice,
  ModuleRowProps,
  ModulesDraft,
  ModulesListProps,
  OffDataTextInput,
  TermsAlertProps,
  TermsLinkProps,
  TrialMeaningInput,
  TurnOffMeaningProps,
} from '@/features/core/church-settings/components/church-modules-page.types';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { LeaveGuard } from '@/shared/components/leave-guard';
import { RetryAlert } from '@/shared/components/retry-alert';
import { useTimezone } from '@/shared/hooks/use-timezone';
import {
  formatCalendarDateOnly,
  formatInstantOf,
} from '@/shared/utils/church-time';
import type { SwitchableModule } from '@/shared/utils/module-state.types';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';

/** The server says why, in words for who asked (#1918). */
const TURN_OFF_NOT_CANCELLABLE = 'MODULE_TURN_OFF_AUTOMATIC';

/** Each Module's own words; one the app doesn't know yet has no row. */
const MODULE_TEXTS = {
  scheduling: {
    name: m.church_modules_scheduling_name,
    description: m.church_modules_scheduling_description,
    turnOffRetention: m.church_modules_scheduling_turn_off_retention,
    turnOnEveryone: m.church_modules_scheduling_turn_on_everyone,
    turnOnKept: m.church_modules_scheduling_turn_on_kept,
    turnOnDeleted: m.church_modules_scheduling_turn_on_deleted,
    waiting: m.church_modules_scheduling_waiting,
    automaticWaiting: m.church_modules_scheduling_automatic_waiting,
    offKept: m.church_modules_scheduling_off_kept,
    offTold: m.church_modules_scheduling_off_told,
    offToldRefused: m.church_modules_scheduling_off_told_refused,
    offDeleted: m.church_modules_scheduling_off_deleted,
    cancelled: m.church_modules_scheduling_turn_off_cancelled,
    cancelTooLate: m.church_modules_scheduling_cancel_too_late,
  },
} satisfies Record<SwitchableModule, object>;

const INCLUDED = [
  m.church_modules_included_people,
  m.church_modules_included_ministries,
  m.church_modules_included_events,
  m.church_modules_included_identity,
  m.church_modules_included_notifications,
];

const isKnown = (module: string): module is SwitchableModule =>
  module in MODULE_TEXTS;

/** A Module's name on screen; one the app doesn't know yet keeps its key. */
export const moduleName = (module: string) =>
  isKnown(module) ? MODULE_TEXTS[module].name() : module;

function isUnsaved({ item, draft }: IsUnsavedInput): boolean {
  const { module, isOn, turningOff, listPriceReais } = item;
  const wanted = draft[module];
  // A Module with no price can't be turned on: such a draft gives way.
  const isPriced = !wanted || listPriceReais !== null;
  return wanted !== undefined && wanted !== isOn && !turningOff && isPriced;
}

/** A list price: whole reais, tax included. */
function pricePerMonth(priceReais: number): string {
  const price = new Intl.NumberFormat(getLocale(), {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(priceReais);
  return m.church_modules_price_per_month({ price });
}

const dayAndMonth = (day: CalendarDay) => formatDayAndMonth({ day });

/** An off Module under a Courtesy: what it costs, with the Courtesy's day. */
function courtesyMeaning({
  free,
  listPriceReais,
}: Pick<ChurchModule, 'free' | 'listPriceReais'>): string | null {
  if (!free || listPriceReais === null) return null;
  if (!free.lastDay) return m.church_modules_courtesy();
  return m.church_modules_courtesy_until({
    date: formatCalendarDay({
      day: parseCalendarDay({ value: free.lastDay }),
    }),
    price: pricePerMonth(listPriceReais),
  });
}

/**
 * What happens to an off Module's data, in the Church's calendar days; nothing
 * for a Module with no retention. While turning on is refused, nobody is asked
 * to do it.
 */
function offDataText({
  texts,
  dataRetention,
  cannotTurnOn,
}: OffDataTextInput): string | null {
  if (!dataRetention) return null;
  const { periodMonths, toldDeletionOn, deletedOn } = dataRetention;
  if (deletedOn) {
    const day = formatCalendarDateOnly({ value: deletedOn });
    return texts.offDeleted({ day });
  }
  if (!toldDeletionOn) return texts.offKept({ months: periodMonths });
  const day = formatCalendarDateOnly({ value: toldDeletionOn });
  return cannotTurnOn ? texts.offToldRefused({ day }) : texts.offTold({ day });
}

/**
 * What a flipped switch means for the Module's Trial, in the Church's days: a
 * first turn-on starts it, one inside it is free to its last day, one after it
 * costs money from today; a turn-off inside it loses the days left, one after
 * it waits for the end of the month already paid for.
 */
function trialMeaning({
  item: { isOn, trial, free, listPriceReais },
  timeZone,
  proRatedCentavos,
}: TrialMeaningInput): string | null {
  const churchToday = today({ instant: now(), timeZone });
  if (isOn) {
    if (!trial) return null;
    const lastDay = parseCalendarDay({ value: trial.lastDay });
    const isInTrial = compareCalendarDays({
      left: churchToday,
      right: lastDay,
    });
    if (isInTrial <= 0) {
      return m.church_modules_trial_off({ date: dayAndMonth(lastDay) });
    }
    const nextMonth = addCalendarMonths({ day: churchToday, months: 1 });
    const monthEnd = addCalendarDays({ day: nextMonth, days: -1 });
    const date = dayAndMonth(monthEnd);
    // Under a Courtesy no month is paid, so nothing speaks of money.
    return free
      ? m.church_modules_month_end_off_courtesy({ date })
      : m.church_modules_month_end_off({ date });
  }
  if (listPriceReais === null) return null;
  const price = pricePerMonth(listPriceReais);
  if (!trial) {
    const days = appConfig.billing.trialDays;
    const lastDay = addCalendarDays({ day: churchToday, days: days - 1 });
    return m.church_modules_trial_new({
      days,
      date: dayAndMonth(lastDay),
      price,
    });
  }
  const lastDay = parseCalendarDay({ value: trial.lastDay });
  return compareCalendarDays({ left: churchToday, right: lastDay }) <= 0
    ? m.church_modules_trial_back({ date: dayAndMonth(lastDay) })
    : proRatedCentavos === undefined
      ? m.church_modules_trial_used({ price })
      : m.church_modules_trial_used_amount({
          price,
          amount: formatCentavos(proRatedCentavos),
        });
}

function confirmLabel(count: number): string {
  if (count === 0) return m.church_modules_confirm();
  return count === 1
    ? m.church_modules_confirm_one()
    : m.church_modules_confirm_many({ count });
}

/** What goes and what stays, with the Open Cycles whose Schedules people stop seeing. */
function TurnOffMeaning({
  texts,
  dataRetention,
  openCycles,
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
    </ul>
  );
}

/** The Terms page, in a tab of its own: a draft here is kept. */
function TermsLink({ version }: TermsLinkProps) {
  return (
    <Link
      to="/terms/$version"
      params={{ version }}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-primary underline underline-offset-4"
    >
      {m.church_modules_terms_read()}
      <span className="sr-only"> {m.home_opens_new_tab()}</span>
    </Link>
  );
}

/** Stays while the Terms in effect aren't accepted: no paid Module turns on. */
function TermsAlert({
  terms: { version, mayAccept },
  ownerNeededId,
}: TermsAlertProps) {
  const titleId = useId();
  return (
    <Alert role="status" aria-labelledby={titleId}>
      <FileText aria-hidden />
      <AlertTitle id={titleId} className="text-sm">
        {m.church_modules_terms_alert_title()}
      </AlertTitle>
      <AlertDescription className="space-y-1 text-sm">
        <p>
          {mayAccept ? (
            m.church_modules_terms_alert_owner({ version })
          ) : (
            <span id={ownerNeededId}>
              {m.church_modules_terms_owner_needed()}
            </span>
          )}{' '}
          {m.church_modules_terms_kept()}
        </p>
        <TermsLink version={version} />
      </AlertDescription>
    </Alert>
  );
}

/** While a newer version is announced: the day it takes effect, and its text. */
function AnnouncedTermsLine({
  announced: { version, effectiveFrom },
}: AnnouncedTermsLineProps) {
  const { churchTimezone } = useTimezone();
  const date = formatCalendarDay({
    day: today({
      instant: parseInstant({ value: effectiveFrom }),
      timeZone: churchTimezone,
    }),
  });
  return (
    <p className="flex items-start gap-2 text-sm">
      <CalendarClock
        aria-hidden
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <span>
        {m.church_modules_terms_announced({ version, date })}{' '}
        <TermsLink version={version} />
      </span>
    </p>
  );
}

function ModuleRow({
  item,
  openCycles,
  isUnsaved: unsaved,
  isSaving,
  notice,
  proRatedCentavos,
  onFlip,
  onNotice,
  turnOnBlocked,
  onModulesChanged,
}: ModuleRowProps) {
  const { module, isOn, turningOff, listPriceReais, dataRetention } = item;
  const texts = MODULE_TEXTS[module];
  // Fails closed, as the server does: no price, or a Bill overdue, no turning on.
  const cannotTurnOn = !isOn && (listPriceReais === null || turnOnBlocked);
  const offText = offDataText({ texts, dataRetention, cannotTurnOn });
  const deletedOn = dataRetention?.deletedOn;
  // Billing asked it for a Module still locked, so nobody cancels it (spec #1552).
  const isAutomaticOff = turningOff?.kind === 'automatic';
  const { churchTimezone } = useTimezone();
  // Under a Courtesy the off row says so before the flip, and never "teste".
  const courtesyText = isOn || cannotTurnOn ? null : courtesyMeaning(item);
  const trialText =
    unsaved && !courtesyText
      ? trialMeaning({ item, timeZone: churchTimezone, proRatedCentavos })
      : null;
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
            {listPriceReais === null ? null : pricePerMonth(listPriceReais)}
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
          {unsaved && isOn ? (
            <TurnOffMeaning
              texts={texts}
              dataRetention={dataRetention}
              openCycles={openCycles}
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
                  : texts.turnOnKept()}
              </li>
            </ul>
          ) : null}
          {turningOff ? (
            <p>
              {turnsOffOn
                ? m.church_modules_month_end_waiting({ date: turnsOffOn })
                : (isAutomaticOff ? texts.automaticWaiting : texts.waiting)({
                    time: formatInstantOf({
                      value: turningOff.latestAt,
                      timeZone: churchTimezone,
                    }),
                  })}
            </p>
          ) : null}
          {!isOn && !unsaved && offText ? <p>{offText}</p> : null}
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

/** A flipped switch is a draft; one button confirms them all, and the server's answer is what shows. */
function ModulesList({
  modules,
  openCycles,
  terms,
  ownerNeededId,
  onChanges,
  proRated,
  turnOnBlocked,
  onModulesChanged,
}: ModulesListProps) {
  const save = useSaveChurchModules({ onModulesChanged });
  const [draft, setDraft] = useState<ModulesDraft>({});
  const [isAccepting, setIsAccepting] = useState(false);
  const [notices, setNotices] = useState<
    Partial<Record<SwitchableModule, ModuleNotice>>
  >({});
  const confirmRef = useRef<HTMLButtonElement>(null);
  const unsaved = modules.filter((item) => isUnsaved({ item, draft }));
  const count = unsaved.length;
  const changes = unsaved.map(({ module, isOn }) => ({ module, isOn: !isOn }));
  const changesKey = JSON.stringify(changes);
  // The next Bill beside the list follows the draft.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the changes
  useEffect(() => onChanges(changes), [changesKey, onChanges]);
  // A paid Module turns on only with the Terms accepted, before or now.
  const needsTerms =
    terms !== null && !terms.isAccepted && unsaved.some(({ isOn }) => !isOn);
  const accepts = needsTerms && terms.mayAccept && isAccepting;
  const isBlocked = needsTerms && !accepts;

  const overtaken = modules.filter(
    ({ module }) =>
      draft[module] !== undefined &&
      !unsaved.some((item) => item.module === module),
  );
  if (overtaken.length > 0 && !save.isPending) {
    // Made elsewhere meanwhile: the draft goes, and the row says so.
    const kept = { ...draft };
    const said = { ...notices };
    for (const { module } of overtaken) {
      delete kept[module];
      said[module] = 'already-changed';
    }
    setDraft(kept);
    setNotices(said);
  }

  const flip = ({ module, isOn }: ChurchModule) => {
    save.reset();
    setNotices({});
    const { [module]: flipped, ...others } = draft;
    setDraft(
      flipped === undefined ? { ...others, [module]: !isOn } : { ...others },
    );
  };

  const confirm = () => {
    if (count === 0 || save.isPending || isBlocked) return;
    setNotices({});
    const acceptedTermsVersion = accepts ? terms.version : undefined;
    save.mutate(
      { changes, acceptedTermsVersion },
      {
        onSuccess: (answer) => {
          setDraft({});
          // A turn-off that waits isn't done: its row says so.
          if (!answer.modules.some(({ turningOff }) => turningOff)) {
            toast.success(m.church_modules_saved_toast());
          }
        },
      },
    );
  };

  return (
    <>
      <ul className="divide-y divide-border">
        {modules.map((item) => (
          <ModuleRow
            key={item.module}
            item={item}
            openCycles={openCycles}
            isUnsaved={unsaved.includes(item)}
            isSaving={save.isPending}
            notice={notices[item.module]}
            turnOnBlocked={turnOnBlocked}
            proRatedCentavos={proRated[item.module]}
            onFlip={() => flip(item)}
            onNotice={(notice) =>
              setNotices({ ...notices, [item.module]: notice })
            }
            onModulesChanged={onModulesChanged}
          />
        ))}
      </ul>
      <div className="space-y-3 border-t pt-4">
        {needsTerms && terms.mayAccept ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Label className="flex min-h-11 items-center gap-3 font-medium text-sm md:min-h-0">
              <Checkbox
                checked={isAccepting}
                onCheckedChange={(checked) => setIsAccepting(checked === true)}
              />
              {m.church_modules_terms_accept({ version: terms.version })}
            </Label>
            <span className="text-sm">
              <TermsLink version={terms.version} />
            </span>
          </div>
        ) : null}
        {save.isError && count > 0 ? (
          <p role="alert" className="text-destructive text-sm">
            {m.church_modules_save_failed()}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            ref={confirmRef}
            type="button"
            // Not disabled, so it keeps the focus after a save.
            aria-disabled={count === 0 || save.isPending || isBlocked}
            // Why it waits is said once, in the Terms alert above the list.
            aria-describedby={
              needsTerms && !terms.mayAccept ? ownerNeededId : undefined
            }
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50 max-md:min-h-11"
            onClick={confirm}
          >
            {save.isPending ? <Spinner /> : null}
            {save.isPending ? m.church_modules_saving() : confirmLabel(count)}
          </Button>
          {count > 0 && !save.isPending ? (
            <Button
              type="button"
              variant="ghost"
              className="max-md:min-h-11"
              onClick={() => {
                confirmRef.current?.focus();
                save.reset();
                setDraft({});
              }}
            >
              {m.church_modules_undo()}
            </Button>
          ) : null}
        </div>
      </div>
      <LeaveGuard
        shouldBlock={() => count > 0 || save.isPending}
        description={m.church_modules_leave_description()}
      />
    </>
  );
}

/**
 * What the whole Church has on (spec #1549): the Owner and Admins only. The
 * route places the next Bill beside the list, for who may see the Church's
 * bills, and the Range chips in the header.
 */
export function ChurchModulesPage({
  onChanges,
  proRated,
  billPanel,
  billingAlert,
  renderRange,
  onModulesChanged,
}: ChurchModulesPageProps) {
  const modulesQuery = useChurchModules();
  const { data } = modulesQuery;
  useAccessFollowsModules(data?.modules);
  const listTitleId = useId();
  const includedTitleId = useId();
  const ownerNeededId = useId();
  const modules = data?.modules.flatMap(({ module, ...state }) =>
    isKnown(module) ? [{ ...state, module }] : [],
  );

  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title={m.nav_modules()}
        description={m.church_modules_description()}
        autoFocusTitle
        aside={data ? renderRange(data) : null}
      />
      {billingAlert}
      {/* Placed by order: the list and the Bill side by side, what is always included below the list. */}
      <div
        className={
          billPanel
            ? 'grid items-start gap-4 lg:grid-cols-[minmax(0,48rem)_minmax(18rem,24rem)]'
            : 'grid gap-4'
        }
      >
        <section
          aria-labelledby={listTitleId}
          className="surface-panel max-w-3xl space-y-4 p-4"
        >
          <h2 id={listTitleId} className="font-semibold text-lg">
            {m.church_modules_list_title()}
          </h2>
          {data?.terms && !data.terms.isAccepted ? (
            <TermsAlert terms={data.terms} ownerNeededId={ownerNeededId} />
          ) : null}
          {data?.terms?.announced ? (
            <AnnouncedTermsLine announced={data.terms.announced} />
          ) : null}
          {data && modules ? (
            <ModulesList
              modules={modules}
              openCycles={data.openCycles}
              terms={data.terms}
              turnOnBlocked={data.turnOnBlocked}
              ownerNeededId={ownerNeededId}
              onChanges={onChanges}
              proRated={proRated}
              onModulesChanged={onModulesChanged}
            />
          ) : modulesQuery.isError ? (
            <RetryAlert
              testId="church-modules-error"
              message={m.church_modules_load_failed()}
              onRetry={() => modulesQuery.refetch()}
            />
          ) : (
            <Pending label={m.church_modules_loading()}>
              <Skeleton className="h-28 w-full" />
            </Pending>
          )}
        </section>
        {billPanel}
        <section
          aria-labelledby={includedTitleId}
          className="surface-panel max-w-3xl space-y-3 p-4"
        >
          <div className="space-y-1">
            <h2 id={includedTitleId} className="font-semibold text-lg">
              {m.church_modules_included_title()}
            </h2>
            <p className="text-muted-foreground text-sm">
              {m.church_modules_included_description()}
            </p>
          </div>
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {INCLUDED.map((label) => (
              <li key={label()} className="flex items-start gap-2">
                <Check
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                />
                {label()}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </WorkspacePage>
  );
}
