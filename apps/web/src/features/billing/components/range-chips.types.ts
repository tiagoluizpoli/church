import type { MemberRangeTextInput } from '@/features/billing/components/billing-profile.types';
import type { GetBilling200 } from '@/infrastructure/api/churchAPI.schemas';

export interface RangeChipsProps extends MemberRangeTextInput {
  /** The page the chips stand on: "modules" or "billing" in their test ids. */
  testIdPrefix: string;
  /** The Courtesy in force; only for who may see the Church's bills. */
  courtesy?: Pick<NonNullable<GetBilling200['courtesy']>, 'until'> | null;
}
