import type { ReactNode } from 'react';
import type { OpenCycle } from '@/features/core/church-settings/components/church-module-cell.types';
import type { ChurchTerms } from '@/features/core/church-settings/components/church-modules-terms.types';
import type { ChurchModule } from '@/features/core/church-settings/components/module-state-meaning.types';
import type {
  GetChurchModules200,
  UpdateChurchModulesBody,
} from '@/infrastructure/api/churchAPI.schemas';

/** One switch, as `previewNextBill` and `updateChurchModules` take it. */
export type ModuleChange = UpdateChurchModulesBody['changes'][number];

/** The change the confirm window asks about; kept while it closes. */
export interface AskedChange {
  change: ModuleChange;
  isOpen: boolean;
}

/** What Billing says of the asked change, for who may see the Church's bills. */
export interface ChangePayment {
  facts: ReactNode;
  /** The amounts for this very change are on screen: it may be confirmed. */
  isReady: boolean;
  /** This month's pro-rated amount, in centavos. */
  proRatedCentavos: number | undefined;
}

/** The Church's Bills as they are now. */
export interface BillsNow {
  /** Unpaid and not overdue, the days a payment takes to clear included. */
  open: number;
  overdue: number;
  /** The asked Module's whole month is on a paid Bill. */
  isMonthPaid: boolean;
}

export interface ModuleChangeWindowProps {
  asked: AskedChange;
  /** The Module as it is now, whatever was asked. */
  item: ChurchModule;
  memberRange: GetChurchModules200['memberRange'];
  openCycles: OpenCycle[];
  terms: ChurchTerms;
  turnOnBlocked: boolean;
  seesBills: boolean;
  /** Null for who may not see them, and while unread. */
  bills: BillsNow | null;
  /** Null when no amount belongs to the change. */
  payment: ChangePayment | null;
  save: SaveState;
  isAccepting: boolean;
  onAccepting: (isAccepting: boolean) => void;
  onConfirm: () => void;
  onClose: () => void;
}

export interface SaveState {
  isPending: boolean;
  isError: boolean;
  isSuccess: boolean;
}

export interface CannotChangeInput
  extends Pick<
    ModuleChangeWindowProps,
    'item' | 'turnOnBlocked' | 'seesBills'
  > {
  change: ModuleChange;
}

export type ChurchSideProps = Pick<
  ModuleChangeWindowProps,
  'item' | 'openCycles' | 'turnOnBlocked' | 'seesBills' | 'bills'
>;

export interface PaymentSideProps
  extends Pick<
    ModuleChangeWindowProps,
    'item' | 'memberRange' | 'seesBills' | 'bills' | 'payment'
  > {
  /** Names Billing's part, which says why Confirm waits. */
  billId: string;
}

/** The window as last drawn while its change could still be made. */
export interface ShownWindow {
  change: ModuleChange;
  body: ReactNode;
  footer: ReactNode;
}
