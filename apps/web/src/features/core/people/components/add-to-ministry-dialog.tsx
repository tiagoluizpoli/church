import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { AddToMinistryDialogProps } from '@/features/core/people/components/add-to-ministry-dialog.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { refusalMessage } from '@/shared/ministry-membership/add-member-refusal';
import { MinistryPlaceFields } from '@/shared/ministry-membership/ministry-place-fields';
import type { MinistryPlaceLevel } from '@/shared/ministry-membership/ministry-place-fields.types';
import { showAddedToast } from '@/shared/ministry-membership/show-added-toast';
import { useMembershipChange } from '@/shared/ministry-membership/use-membership-change';
import { ministryMembersQueryKey } from '@/shared/queries/ministry-members-queries';
import { adminApi } from '@/utils/api-instances';

/**
 * "Adicionar a um ministério" from a person's page (ADR-0019): the Ministry
 * first, then the level, then the Roles; the person joins at once.
 */
export function AddToMinistryDialog({
  memberId,
  personName,
  ministries,
}: AddToMinistryDialogProps) {
  const hintId = useId();
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const queryClient = useQueryClient();
  const { refresh } = useMembershipChange({ memberId });
  const [open, setOpen] = useState(false);
  const [ministryId, setMinistryId] = useState('');
  const [level, setLevel] = useState<MinistryPlaceLevel>('volunteer');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [failure, setFailure] = useState<string>();
  // Until a Ministry is chosen, it asks with none, so the level shows at once.
  const addsLeaders = access.can({
    permission: 'core:ministry-members.change',
    record: {
      churchId: churchId ?? '',
      ministryId: ministryId || null,
      ministryAccessLevel: 'leader',
      operation: 'add',
    },
  });
  const effectiveLevel = addsLeaders ? level : 'volunteer';

  const close = () => {
    setOpen(false);
    setMinistryId('');
    setLevel('volunteer');
    setRoleIds([]);
    setFailure(undefined);
  };

  const refreshAfterAdd = (target: string) =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: ministryMembersQueryKey({ churchId, ministryId: target }),
      }),
      refresh(),
    ]);

  const add = useMutation({
    mutationFn: (target: string) =>
      adminApi.addMinistryMember(target, {
        memberId,
        ministryAccessLevel: effectiveLevel,
        roleIds,
      }),
    onSuccess: async (added, target) => {
      showAddedToast({
        added,
        name: personName,
        refresh: () => refreshAfterAdd(target),
      });
      close();
      await refreshAfterAdd(target);
    },
    onError: async (error, target) => {
      setFailure(refusalMessage(error));
      // Someone else may have added them meanwhile: the page shows what is true now.
      await refreshAfterAdd(target);
    },
  });

  const ready =
    Boolean(ministryId) && (effectiveLevel === 'leader' || roleIds.length > 0);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="min-h-11 md:min-h-0"
      >
        <Plus aria-hidden="true" />
        {m.people_add_to_ministry_open()}
      </Button>
      <ResponsiveFormSurface
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title={m.people_add_to_ministry_title({ name: personName })}
        description={m.ministry_add_member_description()}
        wide
        closeDisabled={add.isPending}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={close}
              disabled={add.isPending}
            >
              {m.ministries_cancel()}
            </Button>
            <Button
              type="button"
              disabled={!ready || add.isPending}
              aria-describedby={ministryId && !ready ? hintId : undefined}
              onClick={() => add.mutate(ministryId)}
            >
              {add.isPending ? <Spinner /> : null}
              {m.ministry_add_member_submit()}
            </Button>
          </>
        }
      >
        {/* The phone drawer's header has no bottom gap: keep the first field off the description. */}
        <div className="max-md:pt-3">
          <MinistryPlaceFields
            ministryId={ministryId}
            ministry={{
              options: ministries,
              label: m.people_add_to_ministry_ministry_label(),
              placeholder: m.people_add_to_ministry_ministry_placeholder(),
              onChange: (value) => {
                setMinistryId(value);
                // Roles belong to one Ministry; never carry them over.
                setRoleIds([]);
                setFailure(undefined);
              },
            }}
            level={
              addsLeaders
                ? {
                    mode: 'choose',
                    value: level,
                    onChange: (next) => {
                      setLevel(next);
                      setFailure(undefined);
                    },
                  }
                : { mode: 'announce', value: 'volunteer' }
            }
            roles={{
              value: roleIds,
              onChange: (next) => {
                setRoleIds(next);
                setFailure(undefined);
              },
              hintId,
            }}
          >
            {failure ? (
              <Alert variant="destructive">
                <AlertDescription>{failure}</AlertDescription>
              </Alert>
            ) : null}
          </MinistryPlaceFields>
        </div>
      </ResponsiveFormSurface>
    </>
  );
}
