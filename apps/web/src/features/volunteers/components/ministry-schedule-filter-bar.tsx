import { m } from '@church/i18n/messages';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  FilterIcon,
} from 'lucide-react';
import { useState } from 'react';
import { assignmentDayLabel } from '../lib/assignment-day-label';
import { MINISTRY_SCHEDULE_SEARCH_MAX_LENGTH } from '../lib/ministry-schedule-filters';
import type { MinistryScheduleFilterBarProps } from './ministry-schedule-filter-bar.types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { useDebouncedSearch } from '@/shared/hooks/use-debounced-search';

const ANY = 'any';

/** My schedule's filter bar: search, then the rest, folded behind "Filters" on phones. */
export function MinistryScheduleFilterBar({
  filters,
  options,
  timeZone,
  disabled,
  onChange,
}: MinistryScheduleFilterBarProps) {
  const { search, setSearch, commitNow } = useDebouncedSearch({
    committed: filters.search ?? '',
    onCommit: (commit) => onChange({ ...filters, ...commit }),
  });
  const [open, setOpen] = useState(false);
  const eventId = filters.eventId ?? ANY;
  const sectorId = filters.sectorId ?? ANY;
  const dateLabel = (date: (typeof options.dates)[number]) =>
    `${assignmentDayLabel({ startTime: date.start, timeZone })} · ${date.title}`;
  // What the folded panel holds and has changed from its default.
  const activeCount = [filters.eventId, filters.sectorId, filters.mine].filter(
    (value) => value !== undefined,
  ).length;
  return (
    <form
      aria-label={m.my_schedule_ministry_filters_label()}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 md:flex md:flex-wrap"
      onSubmit={(event) => {
        event.preventDefault();
        commitNow();
      }}
    >
      <div className="flex min-w-48 flex-1 flex-col gap-1">
        <Label htmlFor="ministry-schedule-filter-search">
          {m.my_schedule_ministry_filter_search()}
        </Label>
        <Input
          id="ministry-schedule-filter-search"
          type="search"
          value={search}
          maxLength={MINISTRY_SCHEDULE_SEARCH_MAX_LENGTH}
          disabled={disabled}
          onChange={(event) => setSearch(event.target.value)}
          className="min-h-11 md:min-h-0"
        />
      </div>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 md:hidden"
        aria-expanded={open}
        aria-controls="ministry-schedule-more-filters"
        onClick={() => setOpen((value) => !value)}
      >
        <FilterIcon className="size-3.5" />
        {m.my_schedule_filters_button()}
        {activeCount > 0 ? (
          <Badge variant="secondary">{activeCount}</Badge>
        ) : null}
        {open ? (
          <ChevronUpIcon className="size-3.5" />
        ) : (
          <ChevronDownIcon className="size-3.5" />
        )}
      </Button>
      <div
        id="ministry-schedule-more-filters"
        className={cn(
          'col-span-2 grid-cols-2 items-end gap-3 md:contents',
          open ? 'grid' : 'hidden',
        )}
      >
        <div
          className={cn(
            'flex min-w-0 flex-col gap-1',
            options.sectors.length > 1 || 'col-span-2',
          )}
        >
          <Label htmlFor="ministry-schedule-filter-date">
            {m.my_schedule_ministry_filter_date()}
          </Label>
          <Select
            value={eventId}
            disabled={disabled}
            onValueChange={(value) =>
              onChange({
                ...filters,
                eventId: !value || value === ANY ? undefined : value,
              })
            }
          >
            <SelectTrigger
              id="ministry-schedule-filter-date"
              className="min-h-11 w-full md:min-h-0 md:w-60"
            >
              <SelectValue>
                {(() => {
                  const date = options.dates.find(
                    (candidate) => candidate.eventId === eventId,
                  );
                  return date
                    ? dateLabel(date)
                    : m.my_schedule_ministry_filter_all_dates();
                })()}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>
                {m.my_schedule_ministry_filter_all_dates()}
              </SelectItem>
              {options.dates.map((date) => (
                <SelectItem key={date.eventId} value={date.eventId}>
                  {dateLabel(date)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {options.sectors.length > 1 ? (
          <div className="flex min-w-0 flex-col gap-1">
            <Label htmlFor="ministry-schedule-filter-sector">
              {m.my_schedule_ministry_filter_sector()}
            </Label>
            <Select
              value={sectorId}
              disabled={disabled}
              onValueChange={(value) =>
                onChange({
                  ...filters,
                  sectorId: !value || value === ANY ? undefined : value,
                })
              }
            >
              <SelectTrigger
                id="ministry-schedule-filter-sector"
                className="min-h-11 w-full md:min-h-0 md:w-44"
              >
                <SelectValue>
                  {options.sectors.find((sector) => sector.id === sectorId)
                    ?.name ?? m.my_schedule_ministry_filter_all_sectors()}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>
                  {m.my_schedule_ministry_filter_all_sectors()}
                </SelectItem>
                {options.sectors.map((sector) => (
                  <SelectItem key={sector.id} value={sector.id}>
                    {sector.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        {/* The group toggles' pattern: one pressed-or-not button, tinted and checked when on. */}
        <Button
          type="button"
          variant="outline"
          aria-pressed={Boolean(filters.mine)}
          disabled={disabled}
          className="col-span-2 min-h-11 aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary aria-pressed:hover:bg-primary/15 md:min-h-0"
          onClick={() =>
            onChange({ ...filters, mine: filters.mine ? undefined : true })
          }
        >
          {filters.mine ? (
            <CheckIcon aria-hidden="true" data-icon="inline-start" />
          ) : null}
          {m.my_schedule_ministry_filter_mine()}
        </Button>
      </div>
    </form>
  );
}
