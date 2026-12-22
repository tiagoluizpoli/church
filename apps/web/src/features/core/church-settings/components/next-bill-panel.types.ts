import type {
  PreviewNextBill200,
  PreviewNextBillBody,
} from '@/infrastructure/api/churchAPI.schemas';

export type NextBill = PreviewNextBill200;
export type NextBillLine = PreviewNextBill200['lines'][number];

export interface NextBillPanelProps {
  /** The unsaved switches; none shows the Bill as the Modules stand. */
  changes: PreviewNextBillBody['changes'];
  /** A Module's name on screen. */
  nameOf: (module: string) => string;
}

export interface LineDetailInput {
  line: NextBillLine;
  issuedOn: string;
}

export type MemberRangeView = PreviewNextBill200['memberRange'];
