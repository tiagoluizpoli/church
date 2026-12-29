import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  type CalendarDay,
  formatCalendarDay,
  formatInstant,
  formatWeekday,
  parseInstant,
} from '@lunalabs/time';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  BlockRowProps,
  BlockTimeProps,
  PublicEventsSectionProps,
} from './public-events-section.types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ListPublicChurchEvents200 } from '@/infrastructure/api/churchAPI.schemas';
import { dayOf, formatTimeOf } from '@/shared/utils/church-time';
import { publicChurchProfileApi } from '@/utils/api-instances';

const MOVED_ONCE_STEPS = 2;

/** Upcoming Public Events, paged by the server; hidden when there are none. */
export function PublicEventsSection({ slug }: PublicEventsSectionProps) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useInfiniteQuery({
      queryKey: ['public-church-events', slug],
      queryFn: ({ pageParam }) =>
        publicChurchProfileApi.listPublicChurchEvents(
          slug,
          pageParam ? { cursor: pageParam } : undefined,
        ),
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (lastPage: ListPublicChurchEvents200) =>
        lastPage.nextCursor,
    });
  const [first] = data?.pages ?? [];
  if (!first) return null;
  const { timezone } = first;
  const events = data?.pages.flatMap((page) => page.items) ?? [];
  if (events.length === 0) return null;

  return (
    <section aria-labelledby="public-events-title" className="mt-8">
      <h2
        id="public-events-title"
        className="font-semibold text-xl tracking-tight"
      >
        {m.public_events_title()}
      </h2>
      <ul className="mt-4 flex flex-col gap-4">
        {events.map((event) => (
          <li
            key={`${event.start}-${event.title}`}
            className="rounded-md border p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-medium">{event.title}</h3>
              {event.cancelled ? (
                <Badge variant="outline">{m.public_events_cancelled()}</Badge>
              ) : null}
            </div>
            <p className="text-muted-foreground text-sm">
              {dayLabel(dayOf({ value: event.start, timeZone: timezone }))}
            </p>
            <ul className="mt-2 flex flex-col gap-2">
              {event.blocks.map((block) => (
                <li key={`${block.start}-${block.label}`}>
                  <BlockRow
                    block={block}
                    eventDay={dayOf({ value: event.start, timeZone: timezone })}
                    timeZone={timezone}
                  />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {hasNextPage ? (
        <Button
          type="button"
          variant="outline"
          className="mt-4"
          disabled={isFetchingNextPage}
          onClick={() => fetchNextPage()}
        >
          {m.public_events_load_more()}
        </Button>
      ) : null}
    </section>
  );
}

/** `domingo, 10/01`: the one date an event is listed under. */
function dayLabel(day: CalendarDay) {
  const locale = getLocale();
  // pt-BR names the weekday alone here: "segunda", not "segunda-feira".
  const weekday = formatWeekday({ day, locale }).replace(/-feira$/, '');
  // `dd/mm`: the year is left out of a list of what is coming.
  const date = formatCalendarDay({ day }).slice(0, 'dd/mm'.length);
  return `${locale === 'pt-BR' ? weekday.toLowerCase() : weekday}, ${date}`;
}

function BlockRow({ block, eventDay, timeZone }: BlockRowProps) {
  const { label, start, place, cancelled, movePath } = block;
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
      {label ? <span className="font-medium">{label}</span> : null}
      <BlockTime
        start={start}
        movePath={movePath}
        eventDay={eventDay}
        timeZone={timeZone}
        cancelled={cancelled}
      />
      {place ? <span className="text-muted-foreground">{place}</span> : null}
      {cancelled ? (
        <Badge variant="outline">{m.public_events_cancelled()}</Badge>
      ) : null}
    </div>
  );
}

function BlockTime({
  start,
  movePath,
  eventDay,
  timeZone,
  cancelled,
}: BlockTimeProps) {
  const [open, setOpen] = useState(false);
  const show = (instant: string) =>
    formatInstant({ instant: parseInstant({ value: instant }), timeZone });
  const current = (
    <span className={cancelled ? 'line-through' : undefined}>
      {show(start)}
    </span>
  );
  const [original] = movePath;
  if (!original) {
    // The event's date is above; a block on another day still says its own.
    return dayOf({ value: start, timeZone }) === eventDay ? (
      <span className={cancelled ? 'line-through' : undefined}>
        {formatTimeOf({ value: start, timeZone })}
      </span>
    ) : (
      current
    );
  }
  if (movePath.length === MOVED_ONCE_STEPS) {
    return (
      <span>
        <s className="text-muted-foreground">{show(original.start)}</s>
        {' → '}
        {current}
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-baseline gap-x-2">
      {current}
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto p-0 max-md:min-h-11"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? m.public_events_history_hide() : m.public_events_history_show()}
      </Button>
      {open ? (
        <span className="text-muted-foreground">
          {movePath.map((step, index) =>
            index === movePath.length - 1 ? (
              <span key={step.start}>{show(step.start)}</span>
            ) : (
              <span key={step.start}>
                <s>{show(step.start)}</s>
                {' → '}
              </span>
            ),
          )}
        </span>
      ) : null}
    </span>
  );
}
