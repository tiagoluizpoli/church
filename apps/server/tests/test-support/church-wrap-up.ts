import { ministrySchedulingSettings } from '@church/db';
import { eq } from 'drizzle-orm';
import { schedulingTestDb } from '@/tests/scheduling-reshape/setup';

export interface SetChurchWrapUpInput {
  churchId: string;
  minutes: number;
}

/** Every Ministry of the Church gets the Wrap-up time; withdrawals keep the real Shift end. */
export async function setChurchWrapUp({
  churchId,
  minutes,
}: SetChurchWrapUpInput) {
  const updated = await schedulingTestDb
    .update(ministrySchedulingSettings)
    .set({ wrapUpMinutes: minutes })
    .where(eq(ministrySchedulingSettings.churchId, churchId))
    .returning({ ministryId: ministrySchedulingSettings.ministryId });
  // With no rows a test would pass at any Wrap-up time while testing nothing.
  if (updated.length === 0) {
    throw new Error(
      `setChurchWrapUp: Church ${churchId} has no Scheduling settings rows to set`,
    );
  }
}
