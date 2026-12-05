import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import {
  LevelOptions,
  RoleChips,
  refusalMessage,
} from '@/features/ministries/components/add-ministry-member-dialog';
import type { AddMemberLevel } from '@/features/ministries/components/add-ministry-member-dialog.types';
import { ministryMembersQueryKey } from '@/features/ministries/ministry-members-queries';
import { useMembershipChange } from '@/features/people/use-membership-change';
import type { GetPerson200AddableMinistriesItem } from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { adminApi } from '@/utils/api-instances';

interface AddToMinistryDialogProps {
  memberId: string;
  personName: string;
  isSelf: boolean;
  /** The server's addable list, already ordered. */
  ministries: GetPerson200AddableMinistriesItem[];
}

/**
 * "Adicionar a um ministério" from a person's page (ADR-0019): the Ministry
 * first, then the level, then the Roles; the person joins at once.
 */
export function AddToMinistryDialog({
  memberId,
  personName,
  isSelf,
  ministries,
}: AddToMinistryDialogProps) {
  const formId = useId();
  const hintId = useId();
  const { isChurchAdmin } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const queryClient = useQueryClient();
  const { refresh } = useMembershipChange({ memberId });
  const [open, setOpen] = useState(false);
  const [ministryId, setMinistryId] = useState('');
  const [level, setLevel] = useState<AddMemberLevel>('volunteer');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [failure, setFailure] = useState<string>();
  const effectiveLevel = isChurchAdmin ? level : 'volunteer';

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
      toast.success(
        isSelf
          ? m.ministry_add_member_added_self({ ministry: added.ministry.name })
          : m.ministry_add_member_added({
              name: personName,
              ministry: added.ministry.name,
            }),
      );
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
        <div className="space-y-5 max-md:pt-3">
          <div className="space-y-2">
            <Label id={`${formId}-ministry`}>
              {m.people_add_to_ministry_ministry_label()}
            </Label>
            <Select
              value={ministryId || null}
              onValueChange={(value) => {
                if (!value || value === ministryId) return;
                setMinistryId(value);
                // Roles belong to one Ministry; never carry them over.
                setRoleIds([]);
                setFailure(undefined);
              }}
            >
              <SelectTrigger
                className="min-h-11 w-full md:min-h-9"
                aria-labelledby={`${formId}-ministry`}
              >
                <SelectValue
                  placeholder={m.people_add_to_ministry_ministry_placeholder()}
                >
                  {(value: string | null) =>
                    ministries.find((ministry) => ministry.id === value)
                      ?.name ?? m.people_add_to_ministry_ministry_placeholder()
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {ministries.map((ministry) => (
                  <SelectItem key={ministry.id} value={ministry.id}>
                    {ministry.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <LevelOptions
            value={level}
            onChange={(next) => {
              setLevel(next);
              setFailure(undefined);
            }}
            isChurchAdmin={isChurchAdmin}
          />
          {ministryId ? (
            <RoleChips
              ministryId={ministryId}
              value={roleIds}
              onChange={(next) => {
                setRoleIds(next);
                setFailure(undefined);
              }}
              optional={effectiveLevel === 'leader'}
              hintId={hintId}
            />
          ) : (
            <fieldset className="space-y-2">
              <legend className="mb-2 font-medium text-sm">
                {m.ministry_add_member_roles_legend()}
              </legend>
              <p className="rounded-lg border border-dashed p-4 text-center text-muted-foreground text-sm">
                {m.people_add_to_ministry_pick_ministry()}
              </p>
            </fieldset>
          )}
          {failure ? (
            <Alert variant="destructive">
              <AlertDescription>{failure}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      </ResponsiveFormSurface>
    </>
  );
}
