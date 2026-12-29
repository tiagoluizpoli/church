import type { ModuleCellProps } from '@/features/core/church-settings/components/church-module-cell.types';
import type { PaymentNow } from '@/features/core/church-settings/components/module-state-meaning.types';

export interface ModuleDetailsWindowProps
  extends Pick<ModuleCellProps, 'item' | 'memberRange' | 'seesBills'> {
  isOpen: boolean;
  onClose: () => void;
  /** As the cell shows it; null with no price in effect. */
  payment: PaymentNow | null;
  /** The last day before a turn-off that waits applies; null when only an Event holds it. */
  lastDayOn: string | null;
  cannotTurnOn: boolean;
}
