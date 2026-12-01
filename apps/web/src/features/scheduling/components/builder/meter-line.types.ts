import type { ReactNode } from 'react';

export interface MeterLineProps {
  /** Names the meter row and its progress bar. */
  titleId: string;
  title: string;
  /** The short reading, e.g. "42/58"; empty when there is nothing to count. */
  value: string;
  /** A few words after the value, e.g. the deadline, or a short error and its retry. */
  note?: ReactNode;
  noteTone?: 'danger' | 'warning';
  track: ReactNode;
  testId?: string;
}
