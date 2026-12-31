import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  formatDayAndMonth,
  formatWeekdayPluralOfIndex,
  parseCalendarDay,
} from '@lunalabs/time';
import {
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  XIcon,
} from 'lucide-react';
import { useId } from 'react';
import {
  dateLabel,
  weekdayForDayKey,
} from '../../../utils/builder/cycle-builder-date.utils';
import type {
  CycleBuilderDateFiltersProps,
  DayRange,
  WeekdayIndex,
} from './cycle-builder-date-filters.types';
import { DatePickerField } from '@/components/date-picker-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

// The outline button sets its own dark border and fill, hence the `dark:` pairs.
const CHOSEN_CLASS =
  'border-primary bg-primary/10 text-primary hover:bg-primary/15 dark:border-primary dark:bg-primary/15 dark:hover:bg-primary/20';
/** A chosen toggle has a border, a tint and a tick, never a tint alone. */
const TOGGLE_CLASS =
  'aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary aria-pressed:hover:bg-primary/15 dark:aria-pressed:border-primary dark:aria-pressed:bg-primary/15';

/**
 * The board's date controls: the search, one button saying which dates show, and
 * the row it opens. Dates, weekdays and De/Até all write the one selection, so
 * choosing one visibly replaces the other.
 */
export function CycleBuilderDateFilters({
  open,
  onOpenChange,
  eventQuery,
  onEventQueryChange,
  selectedDates,
  onSelectedDatesChange,
  selectableDates,
  shownCount,
  eventDates,
  showEmptyDays,
  onShowEmptyDaysChange,
  cycleStartDate,
  cycleEndDate,
  children,
}: CycleBuilderDateFiltersProps) {
  const isPhone = useMediaQuery('(max-width: 767px)');
  const locale = getLocale();
  const id = useId();
  const size = isPhone ? 'touch' : 'default';
  const count = selectedDates.length;
  const [first] = selectedDates;
  const last = selectedDates.at(-1);

  const ofWeekday = (weekday: number) =>
    selectableDates.filter((day) => weekdayForDayKey({ day }) === weekday);
  const isSelection = (days: string[]) =>
    days.length === count && days.every((day) => selectedDates.includes(day));
  const repeats = [0, 1, 2, 3, 4, 5, 6].filter(
    (weekday) =>
      eventDates.filter((day) => weekdayForDayKey({ day }) === weekday).length >
      1,
  ) as WeekdayIndex[];
  const weekday = repeats.find((day) => isSelection(ofWeekday(day)));
  const from = first ? selectableDates.indexOf(first) : -1;
  const isRange =
    weekday === undefined &&
    from !== -1 &&
    isSelection(selectableDates.slice(from, from + count));
  const rangeStart = isRange && first ? first : cycleStartDate;
  const rangeEnd = isRange && last ? last : cycleEndDate;
  const chooseRange = ({ start, end }: DayRange) => {
    const days = selectableDates.filter((day) => day >= start && day <= end);
    // A range with no date in it would read as "show everything".
    if (!days.length) return;
    onSelectedDatesChange(
      days.length === selectableDates.length ? [] : [...days],
    );
  };
  const short = (day: string) =>
    formatDayAndMonth({ day: parseCalendarDay({ value: day }) });
  const label = () => {
    if (!first || !last)
      return m.builder_ui_dates_button_all({ count: shownCount });
    if (count === 1)
      return m.builder_ui_dates_only_one({
        date: dateLabel({ day: first, locale }).toLocaleLowerCase(locale),
      });
    if (weekday !== undefined)
      return m.builder_ui_dates_button_weekday({
        weekdays: formatWeekdayPluralOfIndex({
          index: weekday,
          locale,
        }).toLocaleLowerCase(locale),
        count,
      });
    if (isRange)
      return m.builder_ui_dates_button_range({
        from: short(first),
        to: short(last),
        count,
      });
    return m.builder_ui_dates_only_many({ count });
  };

  return (
    <div className="space-y-3 border-b pb-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={eventQuery}
          onChange={(event) => onEventQueryChange(event.target.value)}
          placeholder={m.builder_ui_search_events_placeholder()}
          aria-label={m.builder_ui_search_events()}
          className={cn('w-52', isPhone && 'h-11 w-full text-sm')}
        />
        <Button
          type="button"
          variant="outline"
          size={size}
          aria-expanded={open}
          aria-controls={id}
          data-testid="cycle-builder-dates-button"
          className={cn(count > 0 && CHOSEN_CLASS)}
          onClick={() => onOpenChange(!open)}
        >
          <CalendarIcon aria-hidden="true" data-icon="inline-start" />
          {label()}
          {open ? (
            <ChevronUpIcon aria-hidden="true" data-icon="inline-end" />
          ) : (
            <ChevronDownIcon aria-hidden="true" data-icon="inline-end" />
          )}
        </Button>
        {/* Open, the row has its own "Todas". */}
        {!open && count > 0 ? (
          <Button
            type="button"
            variant="outline"
            size={size}
            data-testid="cycle-builder-selected-days"
            aria-label={m.builder_ui_dates_show_every()}
            onClick={() => onSelectedDatesChange([])}
          >
            <XIcon aria-hidden="true" data-icon="inline-start" />
            {m.builder_ui_dates_all_short()}
          </Button>
        ) : null}
        <p className="sr-only" aria-live="polite">
          {count === 0
            ? m.builder_ui_dates_showing_all()
            : count === 1
              ? m.builder_ui_dates_selected_one()
              : m.builder_ui_dates_selected_many({ count })}
        </p>
      </div>
      <div id={id} hidden={!open} className="space-y-3">
        {open ? (
          <>
            {children}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              {repeats.length > 0 ? (
                // biome-ignore lint/a11y/useSemanticElements: a fieldset needs a form legend; these toggle buttons are not form fields.
                <div
                  role="group"
                  aria-label={m.builder_ui_repeats()}
                  className="flex flex-wrap gap-1"
                >
                  {repeats.map((day) => (
                    <Button
                      key={day}
                      type="button"
                      variant="outline"
                      size={size}
                      aria-pressed={weekday === day}
                      className={TOGGLE_CLASS}
                      onClick={() =>
                        onSelectedDatesChange(
                          weekday === day ? [] : ofWeekday(day),
                        )
                      }
                    >
                      {weekday === day ? (
                        <CheckIcon
                          aria-hidden="true"
                          data-icon="inline-start"
                        />
                      ) : null}
                      {formatWeekdayPluralOfIndex({ index: day, locale })}
                    </Button>
                  ))}
                </div>
              ) : null}
              <div
                data-testid="cycle-builder-date-range"
                data-chosen={isRange || undefined}
                className={cn(
                  'grid grid-cols-[auto_1fr_auto_1fr] items-center gap-2 text-xs max-md:w-full md:flex',
                  isRange &&
                    '[&_button]:border-primary [&_button]:bg-primary/10 [&_button]:text-primary dark:[&_button]:border-primary dark:[&_button]:bg-primary/15',
                )}
              >
                <span id={`${id}-from-label`}>{m.builder_ui_from()}</span>
                <DatePickerField
                  id={`${id}-from`}
                  aria-labelledby={`${id}-from-label ${id}-from`}
                  data-testid="cycle-builder-date-from"
                  value={rangeStart}
                  onChange={(value) =>
                    chooseRange({ start: value, end: rangeEnd })
                  }
                  minDate={cycleStartDate}
                  maxDate={rangeEnd}
                />
                <span id={`${id}-to-label`}>{m.builder_ui_to()}</span>
                <DatePickerField
                  id={`${id}-to`}
                  aria-labelledby={`${id}-to-label ${id}-to`}
                  data-testid="cycle-builder-date-to"
                  value={rangeEnd}
                  onChange={(value) =>
                    chooseRange({ start: rangeStart, end: value })
                  }
                  minDate={rangeStart}
                  maxDate={cycleEndDate}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size={size}
                aria-pressed={showEmptyDays}
                className={TOGGLE_CLASS}
                onClick={() => onShowEmptyDaysChange(!showEmptyDays)}
              >
                {showEmptyDays ? (
                  <CheckIcon aria-hidden="true" data-icon="inline-start" />
                ) : null}
                {m.builder_ui_dates_show_empty()}
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
