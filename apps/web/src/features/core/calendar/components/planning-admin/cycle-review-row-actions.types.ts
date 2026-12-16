import type { CycleCalendarTableRow } from './planning-admin.types';

export interface EventRowActionsProps {
  cycleId: string;
  row: CycleCalendarTableRow;
  isReadOnly: boolean;
  canPreviewMove: boolean;
  canEdit: boolean;
  canCancel: boolean;
}

export interface BlockRowActionsProps {
  cycleId: string;
  eventId: string;
  eventTimeBlockId: string;
  /** Names the block in the menu and the dialogs. */
  title: string;
  /** The block's own label, as the delete confirmation says it. */
  label: string;
  start: string;
  isHidden: boolean;
  canPreviewMove: boolean;
  canToggleVisibility: boolean;
  canCancel: boolean;
  canDelete: boolean;
  /** The Event's only block stays: Excluir shows, disabled. */
  deleteDisabled: boolean;
  isConfirmingDelete: boolean;
  deletePending: boolean;
  onDeleteOpenChange: (open: boolean) => void;
  onDeleteConfirm: () => void;
}

/** The dialog a row's ⋯ menu opened; the dialogs live outside the menu, which unmounts on close. */
export type RowDialog = 'move' | 'edit' | 'visibility' | 'cancel' | null;
