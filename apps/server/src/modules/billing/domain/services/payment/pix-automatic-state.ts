import type {
  PixAutomaticState,
  PixAutomaticStateInput,
  StoppedWorkingInput,
} from './pix-automatic-state.types';

/**
 * An ended authorization stopped working, which the Owner and Finance are
 * told and Faturamento shows: one the bank refused, or one that had worked
 * (active) and then expired or was revoked at the bank. Our own cancel, and
 * a QR code nobody paid, are not.
 */
export function authorizationStoppedWorking({
  state,
  wasActive,
}: StoppedWorkingInput): boolean {
  if (state === 'refused') return true;
  if (state === 'cancelled') return false;
  return wasActive;
}

/** What Faturamento shows of Pix Automático, from the latest authorization. */
export function pixAutomaticStateOf({
  latest,
}: PixAutomaticStateInput): PixAutomaticState {
  if (!latest) return 'not-set-up';
  const { state, wasActive } = latest;
  if (state === 'pending' || state === 'active') return state;
  return authorizationStoppedWorking({ state, wasActive })
    ? 'stopped'
    : 'not-set-up';
}
