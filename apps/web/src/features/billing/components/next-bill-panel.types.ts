import type { PreviewNextBill200 } from '@/infrastructure/api/churchAPI.schemas';

export type NextBill = PreviewNextBill200;
export type NextBillLine = PreviewNextBill200['lines'][number];

export interface NextBillPanelProps {
  /** A Module's name on screen. */
  nameOf: (module: string) => string;
}

export interface TrialEndInput {
  bill: NextBill;
  /** The line's place in the Bill. */
  index: number;
}

export interface LineDetailInput {
  line: NextBillLine;
  issuedOn: string;
}
