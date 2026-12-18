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
  await schedulingTestDb
    .update(ministrySchedulingSettings)
    .set({ wrapUpMinutes: minutes })
    .where(eq(ministrySchedulingSettings.churchId, churchId));
}
