import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { MinistryArchive } from '@/features/core/ministries/components/ministry-archive';
import { MinistryNameForm } from '@/features/core/ministries/components/ministry-name-form';
import type {
  MinistrySettingsProps,
  SaveInput,
} from '@/features/core/ministries/components/ministry-settings.types';
import { LeaveGuard } from '@/shared/components/leave-guard';
import { MinistrySettingsHeading } from '@/shared/components/ministry-settings-surface';
import {
  invalidateMinistryReads,
  useMinistry,
} from '@/shared/queries/ministry-queries';
import { adminApi } from '@/utils/api-instances';

/** "Geral" of the Ministry's Configurações: its name and archiving. Renaming keeps the identity, so every view shows the new name. */
export function MinistrySettings({
  ministryId,
  hasSchedules,
}: MinistrySettingsProps) {
  const queryClient = useQueryClient();
  const ministry = useMinistry({ ministryId }).data;
  const headingId = useId();
  const nameHeadingId = useId();

  const rename = async ({ name }: SaveInput) => {
    if (name === ministry?.name) return;
    await adminApi.renameMinistry(ministryId, { name });
    await invalidateMinistryReads({ queryClient });
    toast.success(m.ministry_renamed_toast());
  };

  if (!ministry) return null;
  return (
    <>
      <MinistrySettingsHeading
        id={headingId}
        name={m.ministry_settings_general()}
      />
      <div className="grid @2xl:grid-cols-2 items-start gap-x-8 gap-y-6 border-t pt-5">
        <section aria-labelledby={nameHeadingId} className="min-w-0 space-y-4">
          <h3 id={nameHeadingId} className="workspace-section-title">
            {m.ministry_settings_name_title()}
          </h3>
          <div className="max-w-sm">
            <MinistryNameForm
              key={ministry.id}
              initialName={ministry.name}
              onSave={rename}
              renderActions={({ pending, isChanged }) => (
                <>
                  {/* aria-disabled (not disabled) keeps Salvar focusable through a save. */}
                  <Button
                    type="submit"
                    className="aria-disabled:opacity-50"
                    aria-disabled={pending || !isChanged || undefined}
                  >
                    {pending ? <Spinner /> : null}
                    {pending
                      ? m.ministry_settings_saving()
                      : m.ministry_settings_save()}
                  </Button>
                  <LeaveGuard
                    shouldBlock={() => isChanged || pending}
                    description={m.ministry_settings_name_leave_description()}
                  />
                </>
              )}
            />
          </div>
        </section>
        <MinistryArchive
          ministryId={ministry.id}
          name={ministry.name}
          hasSchedules={hasSchedules}
        />
      </div>
    </>
  );
}
