import { appConfig } from '@church/app-config';
import type { ListPriceInput } from '@church/domain-rules/billing-wording';
import { m } from '@church/i18n/messages';
import {
  addCalendarDays,
  addCalendarMonths,
  type CalendarDay,
  compareCalendarDays,
  formatCalendarDay,
  formatDayAndMonth,
  now,
  parseCalendarDay,
  today,
} from '@lunalabs/time';
import type {
  ChurchModule,
  FreeTodayInput,
  InTrialInput,
  NextSizePriceInput,
  NextStepInput,
  OffDataLine,
  OffDataLineInput,
  OffDataTextInput,
  PaymentNow,
  PaymentNowInput,
  TurnOffMeaningInput,
  TurnOnMeaningInput,
  WaitingTextInput,
} from '@/features/core/church-settings/components/module-state-meaning.types';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { formatListPrice } from '@/shared/billing/format-list-price';
import { formatCount } from '@/shared/billing/member-range-text';
import {
  formatCalendarDateOnly,
  formatInstantOf,
} from '@/shared/utils/church-time';

/** A list price a month: whole reais, tax included. */
export function pricePerMonth({
  priceReais,
}: Pick<ListPriceInput, 'priceReais'>): string {
  const price = formatListPrice({ priceReais });
  return m.church_modules_price_per_month({ price });
}

export const dayAndMonth = (day: CalendarDay) => formatDayAndMonth({ day });

/** An off Module under a Courtesy: what it costs, with the Courtesy's day. */
export function courtesyMeaning({
  free,
  listPriceReais,
}: Pick<ChurchModule, 'free' | 'listPriceReais'>): string | null {
  if (!free || listPriceReais === null) return null;
  if (!free.lastDay) return m.church_modules_courtesy();
  return m.church_modules_courtesy_until({
    date: formatCalendarDay({
      day: parseCalendarDay({ value: free.lastDay }),
    }),
    price: pricePerMonth({ priceReais: listPriceReais }),
  });
}

/**
 * What happens to an off Module's data, in the Church's calendar days; nothing
 * for a Module with no retention. While turning on is refused, nobody is asked
 * to do it.
 */
export function offDataText({
  texts,
  dataRetention,
  cannotTurnOn,
}: OffDataTextInput): string | null {
  if (!dataRetention) return null;
  const { deletionOn, toldDeletionOn, deletedOn } = dataRetention;
  if (deletedOn) {
    const day = formatCalendarDateOnly({ value: deletedOn });
    return texts.offDeleted({ day });
  }
  if (!toldDeletionOn) {
    if (!deletionOn) return null;
    const day = formatCalendarDateOnly({ value: deletionOn });
    return cannotTurnOn
      ? texts.offKeptRefused({ day })
      : texts.offKept({ day });
  }
  const day = formatCalendarDateOnly({ value: toldDeletionOn });
  return cannotTurnOn ? texts.offToldRefused({ day }) : texts.offTold({ day });
}

/** The same in a few words, for a Module's cell; a warning once the Church was told the day. */
export function offDataLine({
  dataRetention,
  cannotTurnOn,
}: OffDataLineInput): OffDataLine | null {
  if (!dataRetention) return null;
  const { deletionOn, toldDeletionOn, deletedOn } = dataRetention;
  if (deletedOn) {
    const day = formatCalendarDateOnly({ value: deletedOn });
    return { text: m.church_modules_data_deleted({ day }), isWarning: false };
  }
  if (toldDeletionOn) {
    const day = formatCalendarDateOnly({ value: toldDeletionOn });
    const text = cannotTurnOn
      ? m.church_modules_data_told_refused({ day })
      : m.church_modules_data_told({ day });
    return { text, isWarning: true };
  }
  if (!deletionOn) return null;
  const day = formatCalendarDateOnly({ value: deletionOn });
  return { text: m.church_modules_data_kept({ day }), isWarning: false };
}

/**
 * What to do first with a Module just turned on, while Início still lists its
 * setup steps: gone for good once the Church has opened a Cycle.
 */
export function nextStepText({
  item: { isOn, locked, turningOff },
  texts,
  setupProgress,
}: NextStepInput): string | null {
  if (!isOn || locked || turningOff || !setupProgress) return null;
  const { hasEverOpenedCycle, hasMinistry, hasMinistryWithSectorsAndRoles } =
    setupProgress;
  if (hasEverOpenedCycle) return null;
  if (!hasMinistry) return texts.nextMinistries();
  return hasMinistryWithSectorsAndRoles
    ? texts.nextCycle()
    : texts.nextSectorsAndRoles();
}

/** On, and not on its way out: what goes on being charged. */
export const staysOn = ({ isOn, turningOff }: ChurchModule) =>
  isOn && !turningOff;

/** A locked Module is not billed. */
export const isUnderLock = ({ locked, lockWaiting }: ChurchModule) =>
  locked || lockWaiting;

/** Free with no end: there is no day to pay from. */
export const isFreeForGood = ({ free }: ChurchModule) =>
  free !== null && free.lastDay === null;

/** Free today, by a Courtesy or its Trial. */
export const isFreeToday = ({ item, timeZone }: FreeTodayInput) =>
  item.free !== null || isInTrial({ trial: item.trial, timeZone });

/** Inside the Module's Trial, its last day included, in the Church's days. */
export function isInTrial({ trial, timeZone }: InTrialInput): boolean {
  if (!trial) return false;
  const churchToday = today({ instant: now(), timeZone });
  const lastDay = parseCalendarDay({ value: trial.lastDay });
  return compareCalendarDays({ left: churchToday, right: lastDay }) <= 0;
}

/**
 * What a Module costs, what is paid today first; null with no price in effect.
 * An off one says what turning it on costs, one that is turning off when it
 * stops instead of what comes later.
 */
export function paymentNow({
  item: { isOn, trial, free, listPriceReais },
  cannotTurnOn,
  stops,
  timeZone,
}: PaymentNowInput): PaymentNow | null {
  if (listPriceReais === null) return null;
  const price = pricePerMonth({ priceReais: listPriceReais });
  if (cannotTurnOn) return { today: price, later: null };
  const later = stops ?? m.church_modules_pay_later({ price });
  if (free) {
    if (!free.lastDay) {
      return { today: m.church_modules_pay_courtesy(), later: stops };
    }
    const date = formatCalendarDateOnly({ value: free.lastDay });
    return { today: m.church_modules_pay_courtesy_until({ date }), later };
  }
  if (trial && isInTrial({ trial, timeZone })) {
    const date = dayAndMonth(parseCalendarDay({ value: trial.lastDay }));
    return { today: m.church_modules_pay_free_until({ date }), later };
  }
  if (!isOn && !trial) {
    const days = appConfig.billing.trialDays;
    return { today: m.church_modules_pay_free_days({ days }), later };
  }
  return {
    today: price,
    later: isOn ? stops : m.church_modules_pay_from_turn_on(),
  };
}

/** A Module's price once the Church outgrows its Member Range; null when there is none to name. */
export function nextSizePrice({
  rangePrices,
  memberRange,
}: NextSizePriceInput): string | null {
  const next = rangePrices.find(({ from }) => from > memberRange.from);
  if (memberRange.upTo === null || !next || next.priceReais === null) {
    return null;
  }
  return m.church_modules_next_size_price({
    upTo: formatCount(memberRange.upTo),
    price: pricePerMonth({ priceReais: next.priceReais }),
  });
}

/** What a turn-off that waits is waiting for, in full; null while none does. */
export function waitingText({
  item: { locked, turningOff },
  texts,
  lastDayOn,
  timeZone,
}: WaitingTextInput): string | null {
  if (!turningOff) return null;
  if (lastDayOn) {
    return (
      locked
        ? m.church_modules_month_end_waiting_locked
        : m.church_modules_month_end_waiting
    )({ date: lastDayOn });
  }
  const time = formatInstantOf({ value: turningOff.latestAt, timeZone });
  return turningOff.kind === 'automatic'
    ? texts.automaticWaiting({ time })
    : texts.waiting({ time });
}

/**
 * When a turn-off applies, in the Church's days: at once inside the Trial,
 * which goes on counting, and at the month's end after it.
 */
export function turnOffMeaning({
  item: { locked, trial, free },
  timeZone,
  isMonthPaid,
}: TurnOffMeaningInput): string {
  const churchToday = today({ instant: now(), timeZone });
  const lastDay = trial && parseCalendarDay({ value: trial.lastDay });
  const toLastDay = lastDay
    ? compareCalendarDays({ left: churchToday, right: lastDay })
    : null;
  if (lastDay && toLastDay !== null && toLastDay > 0) {
    const nextMonth = addCalendarMonths({ day: churchToday, months: 1 });
    const monthEnd = addCalendarDays({ day: nextMonth, days: -1 });
    const date = dayAndMonth(monthEnd);
    if (locked) return m.church_modules_month_end_off_locked({ date });
    return isMonthPaid && !free
      ? m.church_modules_month_end_off({ date })
      : m.church_modules_month_end_off_unpaid({ date });
  }
  // Nothing tells the page of a running Event, so the sentence allows for one.
  const atOnce = m.church_modules_turn_off_at_once();
  if (!lastDay) return atOnce;
  // Under a Courtesy it is free for that, whatever the Trial has left.
  const goesOn = free
    ? free.lastDay
      ? m.church_modules_trial_off_courtesy_until({
          date: formatCalendarDateOnly({ value: free.lastDay }),
        })
      : m.church_modules_trial_off_courtesy()
    : toLastDay === 0
      ? m.church_modules_trial_off_last_day()
      : m.church_modules_trial_off({ date: dayAndMonth(lastDay) });
  return `${atOnce} ${goesOn}`;
}

/**
 * When turning a Module on starts to cost, in the Church's days: a first
 * turn-on starts its Trial, one inside it is free to its last day, one after
 * it costs money from today. Null with no price in effect.
 */
export function turnOnMeaning({
  item: { trial, listPriceReais },
  timeZone,
  proRatedCentavos,
}: TurnOnMeaningInput): string | null {
  const churchToday = today({ instant: now(), timeZone });
  if (listPriceReais === null) return null;
  const price = pricePerMonth({ priceReais: listPriceReais });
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
          amount: formatCentavos({ centavos: proRatedCentavos }),
        });
}
