import { m } from '@church/i18n/messages';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useState } from 'react';
import { toast } from 'sonner';
import type {
  AddresseeProps,
  GrantsProps,
  InvitationTarget,
  RefusalBody,
  RevokeDialogProps,
} from './invitation-parts.types';
import { DeletedAccountName } from '@/components/deleted-account-name';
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
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { INVITATIONS_QUERY_KEY } from '@/shared/invitations/invitations-query-key';
import { adminApi, invitationsApi } from '@/utils/api-instances';

const RESEND_REFUSALS: Record<string, () => string> = {
  RESEND_COOLDOWN_ACTIVE: () => m.error_resend_cooldown_active(),
  RESEND_DAILY_CAP_EXCEEDED: () => m.error_resend_daily_cap_exceeded(),
  INVITATION_NOT_PENDING: () => m.error_invitation_not_pending(),
};

/** Refetches every invitation read of the Active Church: the list, its counts and any open invitation page. */
function useRefresh() {
  const queryClient = useQueryClient();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  // Every row of the Active Church may change (siblings, delivery, history); filters stay as they are.
  return () =>
    queryClient.invalidateQueries({
      queryKey: [...INVITATIONS_QUERY_KEY, churchId],
    });
}

/** Who it was sent to; an emptied address is someone who deleted their account (W3). */
export function addresseeOf({ email }: AddresseeProps): string {
  return email || m.person_deleted_account();
}

/** The addressee as a list shows it: a deleted account reads muted, as everywhere. */
export function Addressee({ email }: AddresseeProps) {
  return email ? email : <DeletedAccountName />;
}

/** A ministry row without its Ministry cannot be addressed, so it offers no action. */
export function isAddressable(item: InvitationTarget): boolean {
  return item.kind === 'church' || Boolean(item.ministryId);
}

/** Resend for a row the server allows, dispatched by its tagged kind. */
export function useResend(item: InvitationTarget) {
  const refresh = useRefresh();
  const [pending, setPending] = useState(false);
  const { ministryId, id, email } = item;
  const resend = async () => {
    if (pending) return;
    setPending(true);
    try {
      await (item.kind === 'church'
        ? invitationsApi.resendChurchInvitation(id)
        : adminApi.resendMinistryInvitation(ministryId as string, id));
      toast.success(m.invitations_resend_queued_toast({ email }));
      await refresh();
    } catch (error) {
      const code = isAxiosError<RefusalBody>(error)
        ? error.response?.data?.error
        : undefined;
      const known = code ? RESEND_REFUSALS[code] : undefined;
      toast.error(known ? known() : m.invitations_resend_failed());
      if (code === 'INVITATION_NOT_PENDING') await refresh();
    } finally {
      setPending(false);
    }
  };
  return { pending, resend };
}

/** Revoke behind a confirmation, dispatched by its tagged kind; the server records who, when and why. */
export function RevokeDialog({ item, open, onOpenChange }: RevokeDialogProps) {
  const refresh = useRefresh();
  const [pending, setPending] = useState(false);
  const { ministryId, id, email } = item;
  const revoke = async () => {
    if (pending) return;
    setPending(true);
    try {
      await (item.kind === 'church'
        ? invitationsApi.revokeChurchInvitation(id)
        : adminApi.revokeMinistryInvitation(ministryId as string, id));
      toast.success(m.invitations_revoked_toast({ email }));
      onOpenChange(false);
      await refresh();
    } catch (error) {
      const code = isAxiosError<RefusalBody>(error)
        ? error.response?.data?.error
        : undefined;
      toast.error(
        code === 'INVITATION_NOT_PENDING'
          ? m.error_invitation_not_pending()
          : m.invitations_revoke_failed(),
      );
      onOpenChange(false);
      await refresh();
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
            {m.invitations_revoke_dialog_title({ email })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {item.kind === 'church'
              ? m.invitations_revoke_church_description()
              : m.invitations_revoke_description()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>
            {m.invitations_revoke_cancel()}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={revoke}
          >
            {pending ? <Spinner /> : null}
            {pending
              ? m.invitations_revoking()
              : m.invitations_revoke_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function accessLabel(item: GrantsProps['item']): string | null {
  if (item.ministryAccessLevel === 'leader') {
    return m.ministry_access_level_leader();
  }
  if (item.ministryAccessLevel === 'volunteer') {
    return m.ministry_access_level_volunteer();
  }
  return null;
}

/** Short Access badges: Administrator, or "Ministry · Level". */
export function Grants({ item, cut }: GrantsProps) {
  const access = accessLabel(item);
  return (
    <div className="flex items-center gap-2 text-sm">
      {item.churchAccessLevel ? (
        <Badge variant="secondary">{m.join_church_access_admin()}</Badge>
      ) : null}
      {item.ministryName ? (
        <Badge variant="outline" className={cut ? 'min-w-0 shrink' : undefined}>
          <span data-cut={cut ? '' : undefined}>
            {item.ministryName}
            {access ? ` · ${access}` : ''}
          </span>
        </Badge>
      ) : null}
    </div>
  );
}
