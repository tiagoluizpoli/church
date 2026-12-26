import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/** Whether the caller may turn a Module on in Módulos; asked where one is known to be off. */
export function useMayTurnModulesOn(): boolean {
  // Knowing the Module is off already took a read.
  const { access } = useCallerCapabilities({ onlyWatches: true });
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  return access.can({
    permission: 'core:modules.change',
    record: { churchId },
  });
}
