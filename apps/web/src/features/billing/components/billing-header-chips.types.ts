import type { MemberRangeTextInput } from '@/features/billing/components/billing-profile.types';
import type { GetBilling200 } from '@/infrastructure/api/churchAPI.schemas';

export interface BillingHeaderChipsProps {
  /** Undefined until read, or when that read failed: its two chips wait. */
  range: MemberRangeTextInput | undefined;
  billing: Pick<GetBilling200, 'billCounts' | 'courtesy'> | undefined;
}
