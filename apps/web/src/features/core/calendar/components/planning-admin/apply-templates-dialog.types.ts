import type { ApplyPlanningTemplates201LeftoverEventTimeBlocksItem } from '@/infrastructure/api/churchAPI.schemas';

export interface ApplyTemplatesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cycleId: string;
  selectedCycleName: string;
}

export type Leftover = ApplyPlanningTemplates201LeftoverEventTimeBlocksItem;

/** Template id → checked. `null` until the first list of the entry arrives. */
export type Selection = Record<string, boolean> | null;

export interface ReconcileSelectionInput {
  selection: Selection;
  templateIds: string[];
}
