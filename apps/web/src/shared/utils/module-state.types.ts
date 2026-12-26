import type { CallerCapabilitiesState } from '@/shared/hooks/use-caller-capabilities.types';

/** A Module a Church can turn off, named as the capabilities answer names it. */
export type SwitchableModule = 'scheduling';

export interface IsModuleOffInput
  extends Pick<CallerCapabilitiesState, 'modulesOn'> {
  module: SwitchableModule;
}
