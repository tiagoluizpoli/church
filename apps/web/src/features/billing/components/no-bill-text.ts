import { m } from '@church/i18n/messages';
import { formatDayAndMonth, parseCalendarDay } from '@lunalabs/time';
import type { NextBill } from './next-bill-panel.types';

/** Why the 1st issues no Bill, as the server says it; null when one is issued. */
export function noBillText({
  noBillReason,
  overdueBills,
  issuedOn,
}: Pick<NextBill, 'noBillReason' | 'overdueBills' | 'issuedOn'>):
  | string
  | null {
  switch (noBillReason) {
    case undefined:
      return null;
    case 'courtesy':
      return m.next_bill_courtesy();
    case 'no-module':
      return m.next_bill_no_module();
    case 'turning-off':
      return m.next_bill_no_turning_off();
    case 'locked': {
      const day = parseCalendarDay({ value: issuedOn });
      const issued = formatDayAndMonth({ day });
      return overdueBills === 1
        ? m.next_bill_no_locked_one({ issued })
        : m.next_bill_no_locked_many({ issued });
    }
  }
}
