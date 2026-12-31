import { formatCalendarDay, parseCalendarDay } from '@lunalabs/time';

/** A Courtesy's last day: a calendar day, never moved by a time zone. */
export const courtesyDay = (until: string) =>
  formatCalendarDay({ day: parseCalendarDay({ value: until }) });
