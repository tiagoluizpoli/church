import type { PayNowDialogProps } from './bills.types';
import type { GetBillPayment200 } from '@/infrastructure/api/churchAPI.schemas';

export interface SendBillButtonProps {
  bill: PayNowDialogProps['bill'];
  /** How the Bill is paid; left out, it is read on the press. */
  payment?: GetBillPayment200;
  /** The button's accessible name, where one screen has several. */
  label?: string;
}
