import { InviteDialog } from '@/features/core/invitations/components/invite-dialog';

interface MinistryMembersInviteProps {
  ministryId: string;
}

/** "Convidar pessoa" on a Ministry's Membros tab: the invite dialog with this Ministry chosen. */
export function MinistryMembersInvite({
  ministryId,
}: MinistryMembersInviteProps) {
  // Pinned right, so it never jumps while the counts load.
  return (
    <div className="ms-auto">
      <InviteDialog initialMinistryId={ministryId} secondary />
    </div>
  );
}
