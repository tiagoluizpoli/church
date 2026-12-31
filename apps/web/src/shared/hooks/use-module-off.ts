import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { isModuleOff } from '@/shared/utils/module-state';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

interface UseModuleOffInput {
  module: SwitchableModule;
}

/** Whether the Active Church has the Module off; false while that isn't known. */
export function useModuleOff({ module }: UseModuleOffInput): boolean {
  const { modulesOn } = useCallerCapabilities();
  return isModuleOff({ module, modulesOn });
}
