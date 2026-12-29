import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatWeekdayPluralOfIndex } from '@lunalabs/time';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  FilterIcon,
  XIcon,
} from 'lucide-react';
import { dateLabel } from '../../../utils/builder/cycle-builder-date.utils';
import type {
  CycleBuilderDateFiltersProps,
  DateChoice,
} from './cycle-builder-date-filters.types';
import { DatePickerField } from '@/components/date-picker-field';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useMediaQuery } from '@/hooks/use-media-query';

/** `Label`'s type treatment for a `<legend>`, which names a group of controls. */
const GROUP_LABEL_CLASS =
  'flex select-none items-center gap-2 text-xs leading-none';
/** A chosen toggle has a border, a tint and a tick, never a tint alone. */
const TOGGLE_CLASS =
  'aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary aria-pressed:hover:bg-primary/15';

/**
 * The date-filter toolbar. The row of dates has one control (hidden, the days
 * with events, every day of the cycle). Date filters fold behind one disclosure
 * that says how many are on (B-4); on a phone the search folds there too.
 */
export function CycleBuilderDateFilters({
  open,
  onOpenChange,
  eventQuery,
  onEventQueryChange,
  dateChoice,
  onDateChoiceChange,
  selectedDates,
  onClearSelectedDates,
  dateSpanMode,
  onDateSpanModeChange,
  rangeStart,
  onRangeStartChange,
  rangeEnd,
  onRangeEndChange,
  cycleStartDate,
  cycleEndDate,
  weekdayFilters,
  weekday,
  onWeekdayChange,
  activeDateFilterCount,
  filtersAreDefault,
  onClearFilters,
  visibleDateCount,
  totalDateCount,
}: CycleBuilderDateFiltersProps) {
  const isPhone = useMediaQuery('(max-width: 767px)');
  const locale = getLocale();
  const choices: { value: DateChoice; label: string }[] = [
    { value: 'hidden', label: m.builder_ui_dates_hidden_choice() },
    { value: 'event_dates', label: m.builder_ui_event_dates() },
    { value: 'all_cycle_dates', label: m.builder_ui_all_cycle_dates() },
  ];
  const [firstSelected, ...otherSelected] = selectedDates;
  const onlyLabel =
    dateChoice !== 'hidden' || !firstSelected
      ? null
      : otherSelected.length
        ? m.builder_ui_dates_only_many({ count: selectedDates.length })
        : m.builder_ui_dates_only_one({
            date: dateLabel({ day: firstSelected, locale }).toLocaleLowerCase(
              locale,
            ),
          });
  const foldedCount =
    activeDateFilterCount + (isPhone && eventQuery !== '' ? 1 : 0);
  const search = (
    <div className="space-y-1">
      <Label htmlFor="cycle-builder-event-search">
        {m.builder_ui_search_events()}
      </Label>
      <Input
        id="cycle-builder-event-search"
        value={eventQuery}
        onChange={(event) => onEventQueryChange(event.target.value)}
        placeholder={m.builder_ui_search_events_placeholder()}
        aria-label={m.builder_ui_search_events()}
        className="w-40"
      />
    </div>
  );
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className="space-y-3 border-b pb-3"
    >
      <section className="flex flex-wrap items-end gap-x-6 gap-y-3">
        {isPhone ? null : search}
        {/* A fieldset, not a `Label`: the legend names a group of toggles (B-3). */}
        <fieldset className="space-y-1">
          <legend className={GROUP_LABEL_CLASS}>{m.builder_ui_dates()}</legend>
          <div className="flex flex-wrap gap-1">
            {choices.map(({ value, label }) => (
              <Button
                key={value}
                type="button"
                variant="outline"
                aria-pressed={dateChoice === value}
                // The three fit one line at 390 px.
                className={`${TOGGLE_CLASS} max-md:gap-1 max-md:px-2`}
                onClick={() => onDateChoiceChange(value)}
              >
                {dateChoice === value ? (
                  <CheckIcon aria-hidden="true" data-icon="inline-start" />
                ) : null}
                {label}
              </Button>
            ))}
          </div>
        </fieldset>
        <CollapsibleTrigger
          data-testid="cycle-builder-date-filters"
          render={<Button type="button" variant="outline" />}
        >
          <FilterIcon className="size-3.5" />
          {isPhone
            ? m.my_schedule_filters_button()
            : m.builder_ui_date_filters()}
          {foldedCount > 0 ? (
            <Badge variant="secondary">{foldedCount}</Badge>
          ) : null}
          {open ? (
            <ChevronUpIcon className="size-3.5" />
          ) : (
            <ChevronDownIcon className="size-3.5" />
          )}
        </CollapsibleTrigger>
        {onlyLabel ? (
          <Button
            type="button"
            variant="outline"
            data-testid="cycle-builder-selected-days"
            aria-label={`${onlyLabel}: ${m.builder_ui_dates_show_every()}`}
            className="border-primary bg-primary/10 text-primary hover:bg-primary/15"
            onClick={onClearSelectedDates}
          >
            {onlyLabel}
            <XIcon aria-hidden="true" data-icon="inline-end" />
          </Button>
        ) : null}
        <div className="ml-auto flex items-end gap-3">
          {filtersAreDefault ? null : (
            <Button type="button" variant="ghost" onClick={onClearFilters}>
              {m.builder_ui_clear_filters()}
            </Button>
          )}
          <span className="pb-1.5 text-muted-foreground text-xs">
            {m.builder_ui_dates_visible({
              visible: visibleDateCount,
              total: totalDateCount,
            })}
          </span>
        </div>
      </section>
      <CollapsibleContent className="flex flex-wrap items-end gap-x-6 gap-y-3">
        {isPhone ? search : null}
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="cycle-builder-date-span-mode">
              {m.builder_ui_date_range()}
            </Label>
            {/* No height-forcing wrapper: `SelectTrigger` now reads the
                surrounding `FormControlSizeProvider` like every other
                control on this row (B-7). */}
            <Select
              value={dateSpanMode}
              onValueChange={(value) => {
                if (
                  value === 'starts' ||
                  value === 'ends' ||
                  value === 'within'
                )
                  onDateSpanModeChange(value);
              }}
            >
              <SelectTrigger
                id="cycle-builder-date-span-mode"
                data-testid="cycle-builder-date-span-mode"
                className="w-32"
              >
                <SelectValue>
                  {
                    {
                      starts: m.builder_ui_starts(),
                      ends: m.builder_ui_ends(),
                      within: m.builder_ui_within(),
                    }[dateSpanMode]
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="starts">{m.builder_ui_starts()}</SelectItem>
                <SelectItem value="ends">{m.builder_ui_ends()}</SelectItem>
                <SelectItem value="within">{m.builder_ui_within()}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cycle-builder-date-start-filter">
              {m.builder_ui_from()}
            </Label>
            <DatePickerField
              id="cycle-builder-date-start-filter"
              value={rangeStart}
              onChange={onRangeStartChange}
              placeholder={m.builder_ui_from()}
              minDate={cycleStartDate}
              maxDate={cycleEndDate}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cycle-builder-date-end-filter">
              {m.builder_ui_to()}
            </Label>
            <DatePickerField
              id="cycle-builder-date-end-filter"
              value={rangeEnd}
              onChange={onRangeEndChange}
              placeholder={m.builder_ui_to()}
              minDate={cycleStartDate}
              maxDate={cycleEndDate}
            />
          </div>
        </div>
        {weekdayFilters.length > 0 ? (
          <fieldset className="space-y-1">
            <legend className={GROUP_LABEL_CLASS}>
              {m.builder_ui_repeats()}
            </legend>
            <div className="flex flex-wrap gap-1">
              {weekdayFilters.map((day) => (
                <Button
                  key={day}
                  type="button"
                  variant="outline"
                  aria-pressed={weekday === day}
                  className={TOGGLE_CLASS}
                  onClick={() => onWeekdayChange(weekday === day ? null : day)}
                >
                  {weekday === day ? (
                    <CheckIcon aria-hidden="true" data-icon="inline-start" />
                  ) : null}
                  {formatWeekdayPluralOfIndex({
                    index: day as 0 | 1 | 2 | 3 | 4 | 5 | 6,
                    locale: getLocale(),
                  })}
                </Button>
              ))}
            </div>
          </fieldset>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
