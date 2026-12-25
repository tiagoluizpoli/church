import { m } from '@church/i18n/messages';
import { compareInstants } from '@lunalabs/time';
import type {
  DescribeSpanInput,
  FormatSpanDurationInput,
  IsInvalidInstantRangeInput,
} from './span-description.types';

/** True when `end` is not strictly after `start` — the shared "end must be
 * after start" guard behind every Instant start/end pair in the
 * planning-admin and prepare dialogs. */
export function isInvalidInstantRange({
  start,
  end,
}: IsInvalidInstantRangeInput): boolean {
  return compareInstants({ left: start, right: end }) !== -1;
}

function formatSpanDuration({ durationMinutes }: FormatSpanDurationInput) {
  const hours = Math.floor(durationMinutes / 60);
  const minutes = durationMinutes % 60;

  if (hours === 0) {
    return m.span_duration_minutes({ minutes });
  }

  return minutes === 0
    ? m.span_duration_hours({ hours })
    : m.span_duration_hours_minutes({ hours, minutes });
}

/** `Runs 4h · ends next day` for a span whose end crosses midnight, or
 * `Runs 30m` for a same-day span (ADR-0003's computed-span confirmation). */
export function describeSpan({ span }: DescribeSpanInput): string {
  const duration = formatSpanDuration({
    durationMinutes: span.durationMinutes,
  });

  return span.crossesToNextDay
    ? m.span_runs_next_day({ duration })
    : m.span_runs({ duration });
}
