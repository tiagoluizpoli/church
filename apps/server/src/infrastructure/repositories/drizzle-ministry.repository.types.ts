import type { MinistryReviewAnswer } from '../../domain/contracts/infrastructure/ministry-review-answer';
import type { AnyDrizzleDb } from './drizzle-db.types';

export interface RefuseNameInUseInput<T> {
  write: Promise<T>;
}

export interface DrizzleMinistryRepositoryInput {
  db: AnyDrizzleDb;
  /** The Modules' "needs review" conditions; none flags no row. */
  reviewAnswers?: MinistryReviewAnswer[];
}
