import type { ministryParticipation } from '@church/db';
import type { InferSelectModel } from 'drizzle-orm';

export type MinistryParticipationRow = InferSelectModel<
  typeof ministryParticipation
>;

/** A block the participation's Ministry serves, read from Core's table. */
export interface ParticipationEventTimeBlockInclusionRow {
  churchId: string;
  participationId: string;
  eventTimeBlockId: string;
}
