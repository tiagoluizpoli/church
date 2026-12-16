import type { MinistryCardAction } from '@/features/core/people/components/ministry-card.types';
import type {
  GetPerson200MinistriesItem,
  ListMinistryMembers200ItemsItem,
} from '@/infrastructure/api/churchAPI.schemas';

export interface MinistryMemberActionsProps {
  ministryId: string;
  member: ListMinistryMembers200ItemsItem;
  /** The eye link; a phone card leaves it out, as the whole card opens the person. */
  view?: boolean;
}

/** The chosen action and the membership it acts on, kept while its dialog closes. */
export interface OpenMembershipAction {
  action: MinistryCardAction;
  card: GetPerson200MinistriesItem;
  open: boolean;
}
