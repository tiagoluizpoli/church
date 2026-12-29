import type { RefObject } from 'react';
import type { GetAccountDeletion200 } from '@/infrastructure/api/churchAPI.schemas';

export interface AccountPageProps {
  /** The signed-in User: the photo read is theirs alone. */
  userId: string;
  name: string;
  email: string;
  /** After the account is gone: leave for sign-in and clear this browser. */
  onDeleted: () => Promise<void>;
}

export interface AccountDeletionSectionProps {
  userId: string;
  onDeleted: () => Promise<void>;
}

/** The read's refusal, the same shape a refused delete answers with. */
export type AccountDeletionRefusal = GetAccountDeletion200['refusals'][number];

export type AccountDeletionChurch = GetAccountDeletion200['churches'][number];

export interface DeletionBlockedProps {
  refusals: AccountDeletionRefusal[];
  privacyEmail: string;
  /** The refusal arrived with the delete, after the page had allowed it. */
  changedSinceOpened: boolean;
}

export interface RefusalLineProps {
  refusal: AccountDeletionRefusal;
  privacyEmail: string;
}

export interface DeletionConsequencesProps {
  consequences: GetAccountDeletion200;
  /** Where focus lands when the person opens the deletion. */
  headingRef: RefObject<HTMLHeadingElement | null>;
}

export interface ChurchConsequencesProps {
  church: AccountDeletionChurch;
}

export interface DeletionConfirmFormProps {
  onDeleted: () => Promise<void>;
  /** Something now stops the deletion: the page shows why, in place of the form. */
  onRefused: (refusals: AccountDeletionRefusal[]) => void;
  /** What deleting does may have changed: read it again. */
  onChanged: () => void;
  onClose: () => void;
}

export interface DescribeDeleteErrorInput {
  error: unknown;
  mismatched: boolean;
}

export interface AccountPhotoSectionProps {
  userId: string;
  /** For the initials while there is no photo. */
  name: string;
}

export interface AccountPasswordSectionProps {
  email: string;
}

/** What the auth client hands back when the reset request fails. */
export interface PasswordLinkError {
  status?: number;
}
