import type { ChargeFailureLineInput } from '../domain/contracts/application/charge-failure-line';

/**
 * The line a charging job writes for each Bill that fails (spec #1551
 * section 7: lines name the Church, the Bill and the charge reference). Only
 * the error's class name: the provider's message may echo the payer, so it
 * never goes in, and nor does any of the payer's data.
 */
export function chargeFailureLine({
  job,
  churchId,
  billId,
  chargeReference,
  error,
}: ChargeFailureLineInput): string {
  const church = churchId ? ` church=${churchId}` : '';
  const charge = chargeReference ? ` charge=${chargeReference}` : '';
  return `[${job}] charging failed${church} bill=${billId}${charge} error=${errorNameOf(error)}`;
}

/** As Timed work names it: drizzle leaves its errors named plain "Error". */
export function errorNameOf(error: unknown): string {
  if (!(error instanceof Error)) return 'UnknownError';
  const { name } = error;
  if (typeof name !== 'string' || name === '') return 'UnknownError';
  return name === 'Error' ? error.constructor.name || name : name;
}
