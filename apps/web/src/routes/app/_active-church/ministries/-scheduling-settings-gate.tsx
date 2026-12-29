import type { ReactNode } from 'react';
import type { MinistryInput } from '@/routes/app/_active-church/ministries/-ministry-sections.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { CapabilityGate } from '@/shared/components/capability-gate';
import { ModuleGate } from '@/shared/components/module-gate';

interface SchedulingSettingsGateProps extends MinistryInput {
  children: ReactNode;
}

/** Scheduling's settings of a Ministry: on for the Church, and for who may read them. */
export function SchedulingSettingsGate({
  ministryId,
  children,
}: SchedulingSettingsGateProps) {
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  return (
    <ModuleGate module="scheduling" placement="section">
      <CapabilityGate
        allow={(access) =>
          access.can({
            permission: 'scheduling:usual-setup.view',
            record: { churchId, ministryId },
          })
        }
        refusal="no-access"
      >
        {children}
      </CapabilityGate>
    </ModuleGate>
  );
}
