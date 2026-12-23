import type { MemberRangeTextInput } from '@/features/billing/components/billing-profile.types';

export interface RangeChipsProps extends MemberRangeTextInput {
  /** The page the chips stand on: "modules" or "billing" in their test ids. */
  testIdPrefix: string;
}
