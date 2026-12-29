import type {
  ArchiveBlocker,
  RemovableArchiveUse,
} from '@/features/core/ministries/components/archive-blockers';
import type { ListSectors200SectorsItem } from '@/infrastructure/api/churchAPI.schemas';

export type Sector = ListSectors200SectorsItem;

export interface SectorRegistryProps {
  ministryId: string;
}

export interface SaveInput {
  name: string;
}

/** Which dialog is open; `alternative` archives and then opens Add. */
export type Dialogs =
  | { kind: 'none' }
  | { kind: 'add' }
  | { kind: 'rename'; sector: Sector }
  | { kind: 'archive'; sector: Sector; alternative: boolean };

/** A Ministry's active Sectors, for ChurchAdmins and its own leaders. */
export interface SectorActionsProps {
  sector: Sector;
  onAction: (dialog: Dialogs) => void;
}

export interface ArchiveSectorDialogProps {
  ministryId: string;
  sector: Sector;
  alternative: boolean;
  onClose: () => void;
  onArchived: () => void;
}

export interface Refusal {
  message: string;
  blockers: ArchiveBlocker[];
  /** A failure, not a rule refusal: the dialog keeps its confirm button to try again. */
  retryable: boolean;
  /** Confirming again removes the Sector from the usual setup of these Ministries, which don't use Scheduling now. */
  removable?: RemovableArchiveUse[];
}
