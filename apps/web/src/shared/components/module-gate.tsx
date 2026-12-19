import type { ReactNode } from 'react';
import { AccessPending } from '@/shared/components/capability-gate';
import { ModuleOffScreen } from '@/shared/components/module-off-screen';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { isModuleOff } from '@/shared/utils/module-state';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

interface ModuleGateProps {
  module: SwitchableModule;
  children: ReactNode;
}

/**
 * Around a Module's pages that have no `CapabilityGate` of their own: mounts
 * them only once the Module is known not to be off, so none asks the server first.
 */
export function ModuleGate({ module, children }: ModuleGateProps) {
  const { isResolving, modulesOn } = useCallerCapabilities();
  if (isResolving) return <AccessPending />;
  if (isModuleOff({ module, modulesOn })) {
    return <ModuleOffScreen module={module} />;
  }
  return children;
}
