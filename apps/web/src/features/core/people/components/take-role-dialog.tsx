import { m } from '@church/i18n/messages';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Spinner } from '@/components/ui/spinner';
import { CHURCH_ROLES } from '@/features/core/people/components/access-roles';
import type { TakeRoleDialogProps } from '@/features/core/people/components/person-access-tab.types';
import {
  readMembershipRefusal,
  useMembershipChange,
} from '@/shared/ministry-membership/use-membership-change';
import { peopleApi } from '@/utils/api-instances';

/** Confirms taking a Church-wide role from somebody, or dropping your own; the server enforces who may. */
export function TakeRoleDialog({
  person,
  access,
  role,
  open,
  onOpenChange,
}: TakeRoleDialogProps) {
  const { id: memberId, name } = person;
  const { isSelf, isOwner } = access;
  const { refresh, afterSelfReduction, closeIfStale } = useMembershipChange({
    memberId,
  });
  const [pending, setPending] = useState(false);
  const copy = CHURCH_ROLES[role];
  const roleName = copy.name();
  // The Owner sees the bills as Owner: dropping Financeiro takes nothing from them.
  const dropped =
    isOwner && role === 'finance'
      ? m.person_access_drop_finance_owner_description
      : copy.dropped;
  const close = () => onOpenChange(false);

  const confirm = async () => {
    if (pending) return;
    setPending(true);
    try {
      const { changed } = await peopleApi.revokeAccessRole(memberId, {
        role,
        ministryId: null,
      });
      close();
      if (isSelf && changed) {
        toast.success(m.person_access_dropped_toast({ role: roleName }));
        await afterSelfReduction();
        return;
      }
      toast.success(
        changed
          ? m.person_access_taken_toast({ name, role: roleName })
          : m.people_access_already_changed_toast({ name }),
      );
      await refresh();
    } catch (error) {
      const { code } = readMembershipRefusal(error);
      if (await closeIfStale({ code, close })) return;
      toast.error(m.people_access_failed());
      close();
    } finally {
      setPending(false);
    }
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isSelf
              ? m.person_access_drop_title({ role: roleName })
              : m.person_access_take_title({ role: roleName, name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {isSelf ? dropped() : copy.taken({ name })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>
            {m.people_access_cancel()}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={confirm}
          >
            {pending ? <Spinner /> : null}
            {pending
              ? m.people_access_saving()
              : isSelf
                ? m.person_access_drop()
                : m.person_access_take_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
