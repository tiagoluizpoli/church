import type { UseMutationResult } from '@tanstack/react-query';
import type {
  GetBilling200,
  StartPixAutomatic200,
} from '@/infrastructure/api/churchAPI.schemas';

/** Pix Automático's state on Faturamento; null while the setting is off. */
export type PixAutomaticState = GetBilling200['pixAutomatic'];

export interface PixSectionProps {
  pix: StartPixAutomatic200['pix'];
  /** A line under the title. */
  note?: string;
}

export interface PaymentMethodPanelProps {
  billing: GetBilling200;
}

export interface PixAutomaticOptionProps {
  state: NonNullable<PixAutomaticState>;
  /** The current Bill can be paid: Pagar e ativar makes it the first payment. */
  canPay: boolean;
  /** The current Bill asks for no payment: waived, or below the minimum. */
  nothingToPay: boolean;
}

export interface PixAutomaticStartDialogProps {
  /** Pagar e ativar's request, sent by the button that opened the dialog. */
  start: UseMutationResult<StartPixAutomatic200, Error, void>;
  onClose: () => void;
}
