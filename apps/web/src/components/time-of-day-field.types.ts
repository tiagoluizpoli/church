import type { TimeOfDay } from '@lunalabs/time';

export interface PadInput {
  value: number;
}

export interface ToHHmmInput {
  hour: number;
  minute: number;
}

export interface MinutesOfInput {
  value: TimeOfDay;
}

export interface NearestQuarterValueInput {
  value: TimeOfDay | null;
}

/** What the two segments currently hold, and which one the caret is in. Read
 * from the DOM rather than tracked in parallel state: React Aria owns the
 * segments, only emits a value once *both* are filled, and is the authority on
 * where the caret went after a digit completed one. */
export interface SegmentReading {
  hour: number | null;
  minute: number | null;
  focused: 'hour' | 'minute' | null;
}

export interface ReadSegmentsInput {
  root: HTMLElement | null;
}

export interface OptionsForInput {
  reading: SegmentReading;
  digits: string;
}

export interface TimeOfDayFieldProps {
  id?: string;
  value: TimeOfDay | null;
  onChange: (value: TimeOfDay) => void;
  disabled?: boolean;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'data-testid'?: string;
}
