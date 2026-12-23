import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/**
 * Whether Volunteer Scheduling is locked (spec #1552): read from the rules the
 * shell already holds, read again after a 403 MODULE_LOCKED. Its change
 * controls go; reading stays, and the shell's read-only line says why.
 */
export function useSchedulingLocked(): boolean {
  const { moduleLocks = [] } = useCallerCapabilities({ onlyWatches: true });
  return moduleLocks.some(
    ({ module, locked }) => module === 'scheduling' && locked,
  );
}
