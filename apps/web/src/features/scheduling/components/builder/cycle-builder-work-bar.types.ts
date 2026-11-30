import type { ReactNode } from 'react';
import type { CycleStaffingSummary } from '@/features/scheduling/utils/builder/cycle-builder-staffing.utils';

/** One secondary action of the Escala column: a button, or a "Mais ações" row below `lg`. */
export interface WorkBarAction {
  id: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  /** Shown but `aria-disabled`, with this reason as its description. */
  unavailableReason?: string;
  pending?: boolean;
}

export interface CycleBuilderWorkBarProps {
  /** The Schedule page / Montar escala switch, alone on its row. */
  screenSwitch?: ReactNode;
  /** The Respostas column, left of Escala from `xl`, above it below. */
  answers?: ReactNode;
  staffing: CycleStaffingSummary;
  /** The Escala column's secondary actions, in bar order. */
  actions: WorkBarAction[];
  /** The one primary, at the Escala column's right end. */
  primary?: ReactNode;
  /** True below `lg`: the primary fills its row beside "Mais ações". */
  compact: boolean;
}

export interface EscalaMeterProps {
  staffing: CycleStaffingSummary;
  /** Names the Escala column. */
  titleId: string;
}
