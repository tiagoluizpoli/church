import type { PlanningTemplateSummary } from './planning-admin.types';
import type { TemplateCollisionDialogProps } from './template-collision-dialog';
import type { TemplateEditorState } from './template-editor-form.types';
import type { useTemplateLeaveGuard } from './use-template-leave-guard';

export interface RemovedBlockUsage {
  blockId: string;
  label: string;
  ministryCount: number;
}

export interface UseEditTemplateInput {
  template: PlanningTemplateSummary;
}

export interface UseEditTemplateResult extends TemplateEditorState {
  /** The fresh usage read before a removal failed; Save retries it. */
  usageFailed: boolean;
  /** Removed blocks that still carry Usual setup, awaiting confirmation. */
  confirmation: RemovedBlockUsage[] | null;
  onConfirmRemoval: () => void;
  onCancelRemoval: () => void;
  collisionDialog: TemplateCollisionDialogProps;
  leaveBlocker: ReturnType<typeof useTemplateLeaveGuard>['blocker'];
}
