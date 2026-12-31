import type { usuallyServes, usualSetup } from '@church/db';
import type { InferSelectModel } from 'drizzle-orm';

export type UsualSetupStaffingRow = InferSelectModel<typeof usualSetup>;

/** Core's answer, with Scheduling's staffing only where it serves. */
export interface UsualSetupRow {
  answer: InferSelectModel<typeof usuallyServes>;
  staffing: UsualSetupStaffingRow | null;
}
