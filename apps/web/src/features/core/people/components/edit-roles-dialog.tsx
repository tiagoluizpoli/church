import { m } from '@church/i18n/messages';
import { type FormEvent, useId, useState } from 'react';
import { toast } from 'sonner';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { MembershipDialogProps } from '@/features/core/people/components/membership-dialog.types';
import { UpcomingAssignmentsAlert } from '@/features/core/people/components/upcoming-assignments-alert';
import { MinistryPlaceFields } from '@/shared/ministry-membership/ministry-place-fields';
import {
  readMembershipRefusal,
  useMembershipChange,
} from '@/shared/ministry-membership/use-membership-change';
import type { MembershipFailure } from '@/shared/ministry-membership/use-membership-change.types';
import { peopleApi } from '@/utils/api-instances';

/** Refusals that keep the dialog open with the edits, explained in place. */
const KEPT_OPEN: Record<string, () => string> = {
  MINISTRY_ROLE_REQUIRED: () => m.error_ministry_role_required(),
  INVALID_MINISTRY_ROLE: () => m.error_invalid_ministry_role(),
};

/**
 * Edit Roles on one Ministry Membership: the complete set, saved at once; the
 * server decides what is allowed. The Ministry and level are fixed here, so
 * the place fields show the Roles alone.
 */
export function EditRolesDialog({
  memberId,
  personName,
  card,
  open,
  onOpenChange,
}: MembershipDialogProps) {
  const { refresh, closeIfStale } = useMembershipChange({ memberId });
  const formId = useId();
  const closeDialog = () => onOpenChange(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<MembershipFailure | null>(null);
  const [shownOpen, setShownOpen] = useState(false);
  const names = { name: personName, ministry: card.ministryName };
  const heldArchived = card.roles.filter((role) => role.archived);
  const archivedIds = new Set(heldArchived.map((role) => role.id));
  // A volunteer keeps an active Role (decision 6): archived ones do not count.
  const noActiveRole =
    card.ministryAccessLevel === 'volunteer' &&
    selected.every((id) => archivedIds.has(id));

  // Each opening starts from the Roles held now.
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) {
      setSelected(card.roles.map((role) => role.id));
      setFailure(null);
    }
  }

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (pending || noActiveRole) return;
    setPending(true);
    setFailure(null);
    try {
      const roleIds = [...new Set(selected)];
      await peopleApi.setMinistryRoles(memberId, card.membershipId, {
        roleIds,
      });
      closeDialog();
      toast.success(m.people_roles_saved_toast({ name: personName }));
      await refresh();
    } catch (error) {
      const { code, assignments } = readMembershipRefusal(error);
      if (code === 'UPCOMING_ASSIGNMENTS' && assignments) {
        setFailure({ kind: 'blocked', assignments });
      } else if (KEPT_OPEN[code]) {
        setFailure({ kind: 'message', message: KEPT_OPEN[code]() });
      } else if (!(await closeIfStale({ code, close: closeDialog }))) {
        setFailure({ kind: 'message', message: m.people_roles_failed() });
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <ResponsiveFormSurface
      open={open}
      onOpenChange={onOpenChange}
      title={m.people_edit_roles_title(names)}
      description={m.people_edit_roles_description({ name: personName })}
      medium
      closeDisabled={pending}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={closeDialog}
          >
            {m.people_access_cancel()}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={pending || noActiveRole}
          >
            {pending ? <Spinner /> : null}
            {pending ? m.people_access_saving() : m.people_roles_save()}
          </Button>
        </>
      }
    >
      {/* The phone drawer's header has no bottom gap: keep the first field off the description. */}
      <form id={formId} onSubmit={save} className="max-md:pt-3">
        <MinistryPlaceFields
          ministryId={card.ministryId}
          level={{ mode: 'held', value: card.ministryAccessLevel }}
          roles={{
            value: selected,
            heldArchived,
            error: noActiveRole ? m.error_ministry_role_required() : undefined,
            onChange: setSelected,
          }}
        >
          {failure?.kind === 'message' ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{failure.message}</AlertDescription>
            </Alert>
          ) : null}
          {failure?.kind === 'blocked' ? (
            <UpcomingAssignmentsAlert assignments={failure.assignments} />
          ) : null}
        </MinistryPlaceFields>
      </form>
    </ResponsiveFormSurface>
  );
}
