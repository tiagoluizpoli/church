import type { ReactNode } from 'react';
import type { CycleStaffingSummary } from '@/features/scheduling/utils/builder/cycle-builder-staffing.utils.types';

/** One secondary action of the action row: a button, or a "Mais ações" row below `lg`. */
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
  /** The Horários / Montar escala switch, first in the row. */
  screenSwitch?: ReactNode;
  /** The answers actions (Ver respostas, Lembrar), on the right beside the meters. */
  meterActions?: ReactNode;
  /** The Respostas and Vagas meters, stacked just left of the primary. */
  meters?: ReactNode;
  /** The Schedule's secondary actions, in row order. */
  actions: WorkBarAction[];
  /** The one primary, at the row's right end. */
  primary?: ReactNode;
  /** True below `lg`: the primary fills its row beside "Mais ações". */
  compact: boolean;
}

export interface StaffingMeterProps {
  staffing: CycleStaffingSummary;
}
