import {
  type Instant,
  parseCalendarDay,
  today,
  toInstant,
  toTimeOfDay,
} from '@lunalabs/time';
import { DatePickerField } from '@/components/date-picker-field';
import { TimeOfDayField } from '@/components/time-of-day-field';

export interface InstantFieldProps {
  idPrefix: string;
  value: Instant;
  timeZone: string;
  onChange: (instant: Instant) => void;
  disabled?: boolean;
  /** Shows only the time; the day stays the value's own. */
  dateHidden?: boolean;
  'aria-labelledby'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'data-testid'?: string;
}

/**
 * CalendarDay + TimeOfDay entry for a single Instant, combined through the
 * Church Timezone (`toInstant`) — replaces a native `datetime-local` input.
 * Reading and writing both funnel through the Church Timezone, so the pair
 * always names the same moment the leader sees, regardless of the browser's
 * ambient zone (ADR-0003).
 */
export function InstantField({
  idPrefix,
  value,
  timeZone,
  onChange,
  disabled,
  dateHidden = false,
  'aria-labelledby': ariaLabelledby,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedby,
  'data-testid': dataTestId,
}: InstantFieldProps) {
  const day = today({ instant: value, timeZone });
  const time = toTimeOfDay({ instant: value, timeZone });

  return (
    // Where the two don't fit side by side, each takes a row.
    <div className={dateHidden ? 'w-28' : 'flex flex-wrap gap-2'}>
      {dateHidden ? null : (
        <div className="min-w-0 grow-[999] basis-32">
          <DatePickerField
            id={`${idPrefix}-date`}
            value={day}
            aria-labelledby={ariaLabelledby}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedby}
            disabled={disabled}
            data-testid={dataTestId ? `${dataTestId}-date` : undefined}
            onChange={(nextDayValue) =>
              onChange(
                toInstant({
                  day: parseCalendarDay({ value: nextDayValue }),
                  time,
                  timeZone,
                }),
              )
            }
          />
        </div>
      )}
      <div className={dateHidden ? undefined : 'grow basis-28'}>
        <TimeOfDayField
          id={`${idPrefix}-time`}
          value={time}
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedby}
          disabled={disabled}
          aria-labelledby={ariaLabelledby}
          data-testid={dataTestId ? `${dataTestId}-time` : undefined}
          onChange={(nextTime) =>
            onChange(toInstant({ day, time: nextTime, timeZone }))
          }
        />
      </div>
    </div>
  );
}
