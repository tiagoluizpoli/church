import type {
  ChurchTimezoneContext,
  RequireChurchTimezoneInput,
} from '@/shared/utils/active-church-timezone.types';

/**
 * A resolved status always carries its Church Timezone (ADR-0003). One
 * without it is a broken contract, and guessing a zone would silently shift
 * every time on screen (#150) — so this throws and the route fails instead.
 */
export function requireChurchTimezone({
  status,
}: RequireChurchTimezoneInput): ChurchTimezoneContext {
  if (!status.timezone) {
    throw new Error(
      'The Active Church status did not resolve with a Church Timezone',
    );
  }
  return { churchId: status.churchId, churchTimezone: status.timezone };
}
