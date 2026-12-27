import type { PayNowDialogProps } from './bills.types';

export interface SendBillButtonProps {
  bill: PayNowDialogProps['bill'];
  /** The provider's payment page of the Bill's charge. */
  pageUrl: string;
}
