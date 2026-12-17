import type { ReactNode } from 'react';
import type { PlanningTemplateSummary } from './planning-admin.types';

export interface TemplateEditDialogProps {
  templateId: string;
}

export interface EditSurfaceProps {
  onClose: () => void;
  closeDisabled?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}

export interface TemplateEditFormProps {
  template: PlanningTemplateSummary;
  footerSlot: HTMLDivElement | null;
  onPendingChange: (pending: boolean) => void;
  onClose: () => void;
}
