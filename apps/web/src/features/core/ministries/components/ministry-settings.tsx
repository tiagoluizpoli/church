import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FormControlSizeProvider } from '@/components/ui/form-control-size';
import { Spinner } from '@/components/ui/spinner';
import { MinistryArchive } from '@/features/core/ministries/components/ministry-archive';
import { MinistryNameForm } from '@/features/core/ministries/components/ministry-name-form';
import type {
  MinistrySettingsProps,
  SaveInput,
} from '@/features/core/ministries/components/ministry-settings.types';
import { MD_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { CapabilityGate } from '@/shared/components/capability-gate';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import {
  invalidateMinistryReads,
  useMinistry,
} from '@/shared/queries/ministry-queries';
import { isModuleOff } from '@/shared/utils/module-state';
import { adminApi } from '@/utils/api-instances';

/** For who may change the Church's Ministries. Renaming keeps the identity, so every view shows the new name. */
export function MinistrySettings({
  ministryId,
  modules,
}: MinistrySettingsProps) {
  const queryClient = useQueryClient();
  const ministry = useMinistry({ ministryId }).data;
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';

  const { modulesOn } = useCallerCapabilities();
  const isPhone = !useMediaQuery(MD_MEDIA_QUERY);
  const shownModules = modules.filter(
    ({ module }) => !isModuleOff({ module, modulesOn }),
  );

  const hasModules = shownModules.length > 0;

  const rename = async ({ name }: SaveInput) => {
    await adminApi.renameMinistry(ministryId, { name });
    await invalidateMinistryReads({ queryClient });
    toast.success(m.ministry_renamed_toast());
  };

  return (
    <CapabilityGate
      allow={(access) =>
        access.can({
          permission: 'core:ministries.change',
          record: { churchId },
        })
      }
      refusal="no-access"
    >
      {ministry ? (
        <FormControlSizeProvider size={isPhone ? 'touch' : 'default'}>
          <div className="space-y-4">
            {/* From lg the name and the Modules share a row, each as wide as Arquivar at most. */}
            <div
              className={
                hasModules
                  ? 'grid gap-4 lg:grid-cols-[repeat(2,minmax(0,36rem))]'
                  : undefined
              }
            >
              <section
                className={
                  hasModules
                    ? 'surface-panel space-y-4 p-4'
                    : 'surface-panel space-y-4 p-4 lg:max-w-xl'
                }
              >
                <h2 className="font-semibold text-lg">
                  {m.ministry_settings_name_title()}
                </h2>
                <div className="max-w-sm">
                  <MinistryNameForm
                    key={ministry.id}
                    initialName={ministry.name}
                    onSave={rename}
                    renderActions={(pending) => (
                      <Button type="submit" disabled={pending}>
                        {pending ? <Spinner /> : null}
                        {pending
                          ? m.ministry_settings_saving()
                          : m.ministry_settings_save()}
                      </Button>
                    )}
                  />
                </div>
              </section>
              {hasModules ? (
                <section className="surface-panel max-w-xl space-y-4 p-4">
                  <h2 className="font-semibold text-lg">
                    {m.ministry_modules_title()}
                  </h2>
                  <ul className="divide-y divide-border">
                    {shownModules.map(({ module, Row }) => (
                      <li key={module} className="py-4 first:pt-0 last:pb-0">
                        {/* Keyed by Ministry: another Ministry's settings start clean. */}
                        <Row key={ministry.id} ministryId={ministry.id} />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
            <MinistryArchive ministryId={ministry.id} name={ministry.name} />
          </div>
        </FormControlSizeProvider>
      ) : null}
    </CapabilityGate>
  );
}
