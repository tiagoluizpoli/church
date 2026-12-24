import { m } from '@church/i18n/messages';
import {
  addCalendarMonths,
  firstOfMonth,
  formatCalendarDay,
  parseCalendarDay,
} from '@lunalabs/time';
import { CalendarClock } from 'lucide-react';
import { useId } from 'react';
import type { CourtesyEndingAlertProps } from './bills.types';
import { courtesyDay } from './courtesy-day';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

/** From the ending notice on: the last free day and the 1st the Bills come back. */
export function CourtesyEndingAlert({ until }: CourtesyEndingAlertProps) {
  const titleId = useId();
  const back = addCalendarMonths({
    day: firstOfMonth({ day: parseCalendarDay({ value: until }) }),
    months: 1,
  });
  return (
    <Alert role="status" aria-labelledby={titleId}>
      <CalendarClock aria-hidden />
      <AlertTitle id={titleId} className="text-sm">
        {m.billing_courtesy_ending_title({ date: courtesyDay(until) })}
      </AlertTitle>
      <AlertDescription className="text-sm">
        {m.billing_courtesy_ending_description({
          date: formatCalendarDay({ day: back }),
        })}
      </AlertDescription>
    </Alert>
  );
}
