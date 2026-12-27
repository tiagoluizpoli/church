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
  NextStepInput,
  OffDataTextInput,
  TrialMeaningInput,
  TrialStateInput,
} from '@/features/core/church-settings/components/module-state-meaning.types';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { formatListPrice } from '@/shared/billing/format-list-price';
import { formatCalendarDateOnly } from '@/shared/utils/church-time';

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
    return texts.offKept({
      day: formatCalendarDateOnly({ value: deletionOn }),
    });
  }
  const day = formatCalendarDateOnly({ value: toldDeletionOn });
  return cannotTurnOn ? texts.offToldRefused({ day }) : texts.offTold({ day });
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

/** An on Module still inside its Trial: free to its last day, then its price. */
export function trialRunning({
  item: { isOn, trial, free, listPriceReais },
  timeZone,
}: TrialStateInput): string | null {
  if (!isOn || !trial || free || listPriceReais === null) return null;
  const lastDay = parseCalendarDay({ value: trial.lastDay });
  const churchToday = today({ instant: now(), timeZone });
  if (compareCalendarDays({ left: churchToday, right: lastDay }) > 0) {
    return null;
  }
  return m.church_modules_trial_running({
    date: dayAndMonth(lastDay),
    price: pricePerMonth({ priceReais: listPriceReais }),
  });
}

/**
 * What a flipped switch means for the Module's Trial, in the Church's days: a
 * first turn-on starts it, one inside it is free to its last day, one after it
 * costs money from today; a turn-off inside it applies at once and stops no
 * day of it, one after it waits for the end of the month already paid for.
 */
export function trialMeaning({
  item: { isOn, locked, trial, free, listPriceReais },
  timeZone,
  proRatedCentavos,
  owes,
}: TrialMeaningInput): string | null {
  const churchToday = today({ instant: now(), timeZone });
  if (isOn) {
    if (!trial) return null;
    const lastDay = parseCalendarDay({ value: trial.lastDay });
    const toLastDay = compareCalendarDays({
      left: churchToday,
      right: lastDay,
    });
    if (toLastDay <= 0) {
      // Under a Courtesy it is free for that, whatever the Trial has left.
      if (free) {
        return free.lastDay
          ? m.church_modules_trial_off_courtesy_until({
              date: formatCalendarDateOnly({ value: free.lastDay }),
            })
          : m.church_modules_trial_off_courtesy();
      }
      if (toLastDay === 0) return m.church_modules_trial_off_last_day();
      return m.church_modules_trial_off({ date: dayAndMonth(lastDay) });
    }
    const nextMonth = addCalendarMonths({ day: churchToday, months: 1 });
    const monthEnd = addCalendarDays({ day: nextMonth, days: -1 });
    const date = dayAndMonth(monthEnd);
    if (locked) return m.church_modules_month_end_off_locked({ date });
    // Under a Courtesy, or with a Bill overdue, no month is paid.
    return free || owes
      ? m.church_modules_month_end_off_courtesy({ date })
      : m.church_modules_month_end_off({ date });
  }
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
