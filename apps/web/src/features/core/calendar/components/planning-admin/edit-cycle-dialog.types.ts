import type { CycleFormValues } from './cycle-form-dialog';

export interface EditCycleDialogCycle extends CycleFormValues {
  id: string;
}

export interface EditCycleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cycle: EditCycleDialogCycle;
}
