import { m } from '@church/i18n/messages';
import { formatTimeOf } from '@/shared/utils/church-time';

interface ArrivalLabelInput {
  /** When the team that sets up arrives; null when the Shift has no arrival. */
  arrivalTime: string | null;
  timeZone: string;
}

/** `Chegada 08:30` in the Church Timezone, or null when there is no arrival to show. */
export function arrivalLabel({
  arrivalTime,
  timeZone,
}: ArrivalLabelInput): string | null {
  if (!arrivalTime) return null;
  return m.assignment_arrival({
    time: formatTimeOf({ value: arrivalTime, timeZone }),
  });
}

/** ` · Chegada 08:30`, to follow a Shift's time, or null when it has no arrival. */
export function withArrival(input: ArrivalLabelInput): string | null {
  const arrival = arrivalLabel(input);
  // The dot keeps to the word before it, so no wrapped line starts with one.
  return arrival ? `\u00a0· ${arrival}` : null;
}
