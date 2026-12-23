import type { GetAccountDeletion200 } from '@/infrastructure/api/churchAPI.schemas';
import type { Rect } from '@/shared/utils/image-crop.types';

export interface AccountPageProps {
  /** The signed-in User: the photo read is theirs alone. */
  userId: string;
  name: string;
  email: string;
  /** After the account is gone: leave for sign-in and clear this browser. */
  onDeleted: () => Promise<void>;
}

export interface AccountDeletionSectionProps {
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

export interface PhotoCropDialogProps {
  /** The picture, already checked and brought down; the dialog is open while there is one. */
  file: File | null;
  /** For the menu preview's initials. */
  name: string;
  /** The square PNG to upload. */
  onConfirm: (file: File) => void;
  onCancel: () => void;
}

export type PhotoCropEditorProps = Omit<PhotoCropDialogProps, 'file'> & {
  file: File;
};

export interface DrawSquareInput {
  source: HTMLImageElement;
  rect: Rect;
  side: number;
}
