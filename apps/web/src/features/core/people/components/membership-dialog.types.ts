import type { GetPerson200MinistriesItem } from '@/infrastructure/api/churchAPI.schemas';

/** One Ministry Membership dialog, opened by whoever offers the action (a card button, a row menu). */
export interface MembershipDialogProps {
  memberId: string;
  personName: string;
  card: GetPerson200MinistriesItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** A dialog whose change can shrink the caller's own reach. */
export interface SelfAwareMembershipDialogProps extends MembershipDialogProps {
  /** The member is the caller. */
  isSelf: boolean;
}
