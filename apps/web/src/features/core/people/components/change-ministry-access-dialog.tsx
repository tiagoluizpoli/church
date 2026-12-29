import { m } from '@church/i18n/messages';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import type { ChangeMinistryAccessDialogProps } from '@/features/core/people/components/membership-dialog.types';
import { UpcomingAssignmentsAlert } from '@/features/core/people/components/upcoming-assignments-alert';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { MinistryPlaceFields } from '@/shared/ministry-membership/ministry-place-fields';
import {
  readMembershipRefusal,
  useMembershipChange,
} from '@/shared/ministry-membership/use-membership-change';
import type { MembershipFailure } from '@/shared/ministry-membership/use-membership-change.types';
import { peopleApi } from '@/utils/api-instances';

/** Make leader / Make volunteer on one Ministry card; a demotion with no active Role asks for Roles in the same dialog. */
export function ChangeMinistryAccessDialog({
  memberId,
  personName,
  card,
  isSelf,
  drop,
  take,
  open,
  onOpenChange,
}: ChangeMinistryAccessDialogProps) {
  const { refresh, afterSelfReduction, closeIfStale } = useMembershipChange({
    memberId,
  });
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const closeDialog = () => onOpenChange(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<MembershipFailure | null>(null);
  const [required, setRequired] = useState(false);
  const [serverNeedsRole, setServerNeedsRole] = useState(false);
  const [shownOpen, setShownOpen] = useState(false);
  const promoting = card.ministryAccessLevel === 'volunteer';
  const names = { name: personName, ministry: card.ministryName };
  const levelDescriptions = schedulingOff
    ? {
        leader: m.people_make_leader_description_scheduling_off,
        volunteer: m.people_make_volunteer_description_scheduling_off,
      }
    : {
        leader: m.people_make_leader_description,
        volunteer: m.people_make_volunteer_description,
      };
  const heldArchived = card.roles.filter((role) => role.archived);
  const archivedIds = new Set(heldArchived.map((role) => role.id));
  const needsRoles =
    !promoting &&
    (serverNeedsRole || card.roles.every((role) => role.archived));
  const selfDemotion = !promoting && isSelf;
  const dropping = promoting ? undefined : drop;
  const taking = !promoting && take;
  const label = promoting
    ? m.people_make_leader()
    : dropping
      ? m.person_access_drop()
      : taking
        ? m.person_access_take_confirm()
        : m.people_make_volunteer();
  const leadership = m.person_access_role_in({
    role: m.ministry_access_level_leader(),
    ministry: card.ministryName,
  });
  // With a Role still to choose, the text can't promise the same Roles.
  const takenDescription = needsRoles
    ? schedulingOff
      ? m.person_access_take_leader_roles_description_scheduling_off
      : m.person_access_take_leader_roles_description
    : schedulingOff
      ? m.person_access_take_leader_description_scheduling_off
      : m.person_access_take_leader_description;

  // Each opening starts from the Roles held now.
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) {
      setSelected(card.roles.map((role) => role.id));
      setFailure(null);
      setRequired(false);
      setServerNeedsRole(false);
    }
  }

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    if (needsRoles && selected.every((id) => archivedIds.has(id))) {
      setRequired(true);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const roleIds = [...new Set(selected)];
      await peopleApi.changeMinistryAccess(memberId, card.membershipId, {
        accessLevel: promoting ? 'leader' : 'volunteer',
        ...(needsRoles ? { roleIds } : {}),
      });
      closeDialog();
      if (selfDemotion) {
        toast.success(m.people_made_own_volunteer_toast(names));
        await afterSelfReduction();
        return;
      }
      toast.success(
        promoting
          ? m.people_made_leader_toast(names)
          : m.people_made_volunteer_toast(names),
      );
      await refresh();
    } catch (error) {
      const { code, assignments } = readMembershipRefusal(error);
      if (code === 'UPCOMING_ASSIGNMENTS' && assignments) {
        setFailure({ kind: 'blocked', assignments });
      } else if (code === 'MINISTRY_ROLE_REQUIRED') {
        // The card was stale: it held an active Role the server no longer sees.
        setServerNeedsRole(true);
        setRequired(true);
      } else if (code === 'INVALID_MINISTRY_ROLE') {
        setFailure({
          kind: 'message',
          message: m.error_invalid_ministry_role(),
        });
      } else if (!(await closeIfStale({ code, close: closeDialog }))) {
        setFailure({
          kind: 'message',
          message: m.people_ministry_access_failed(),
        });
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      {/* As wide as Editar funções: the Roles a demotion asks for wrap landscape. */}
      <DialogContent showCloseButton={false} className="sm:max-w-2xl">
        <form onSubmit={save} className="flex min-h-0 flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {promoting
                ? isSelf
                  ? m.people_make_leader_own_title(names)
                  : m.people_make_leader_title(names)
                : dropping
                  ? m.person_access_drop_title({ role: leadership })
                  : taking
                    ? m.person_access_take_title({
                        role: leadership,
                        name: personName,
                      })
                    : selfDemotion
                      ? m.people_make_volunteer_own_title(names)
                      : m.people_make_volunteer_title(names)}
            </DialogTitle>
            <DialogDescription>
              {promoting
                ? levelDescriptions.leader(names)
                : dropping
                  ? dropping.canTakeBack
                    ? m.person_access_drop_leader_reversible_description(names)
                    : m.person_access_drop_leader_description(names)
                  : taking
                    ? takenDescription(names)
                    : selfDemotion
                      ? m.people_make_volunteer_own_description(names)
                      : levelDescriptions.volunteer(names)}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4 empty:hidden">
            {!promoting && card.isLastLeader ? (
              <Alert role="status">
                <AlertDescription>
                  {m.people_last_leader_warning(names)}
                </AlertDescription>
              </Alert>
            ) : null}
            {needsRoles ? (
              <>
                <p className="text-sm">
                  {m.people_make_volunteer_roles_prompt(names)}
                </p>
                <MinistryPlaceFields
                  ministryId={card.ministryId}
                  level={{ mode: 'held', value: 'volunteer' }}
                  roles={{
                    value: selected,
                    heldArchived,
                    error: required
                      ? m.error_ministry_role_required()
                      : undefined,
                    onChange: (next) => {
                      setRequired(false);
                      setSelected(next);
                    },
                  }}
                />
              </>
            ) : null}
            {failure?.kind === 'message' ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{failure.message}</AlertDescription>
              </Alert>
            ) : null}
            {failure?.kind === 'blocked' ? (
              <UpcomingAssignmentsAlert assignments={failure.assignments} />
            ) : null}
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="max-md:min-h-11"
              disabled={pending}
              onClick={closeDialog}
            >
              {m.people_access_cancel()}
            </Button>
            <Button
              type="submit"
              variant={dropping || taking ? 'destructive' : 'default'}
              className="max-md:min-h-11"
              disabled={pending}
            >
              {pending ? <Spinner /> : null}
              {pending ? m.people_access_saving() : label}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
