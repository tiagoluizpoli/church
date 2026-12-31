import type { PayNowDialogProps } from './bills.types';

export interface SendBillButtonProps {
  bill: PayNowDialogProps['bill'];
  /** The provider's payment page of the Bill's charge; left out, it is read on the press. */
  pageUrl?: string;
  /** The button's accessible name, where one screen has several. */
  label?: string;
}
