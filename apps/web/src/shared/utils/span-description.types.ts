import type { Instant, Span } from '@lunalabs/time';

export interface IsInvalidInstantRangeInput {
  start: Instant;
  end: Instant;
}

export interface FormatSpanDurationInput {
  durationMinutes: number;
}

export interface DescribeSpanInput {
  span: Span;
}
