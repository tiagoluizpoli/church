import type { MinistryReviewAnswer } from '../../domain/contracts/infrastructure/ministry-review-answer';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface RefuseNameInUseInput<T> {
  write: Promise<T>;
}

export interface DrizzleMinistryRepositoryInput {
  db: AnyDrizzleDb;
  /** The Modules' "needs review" conditions; an empty list flags no row. */
  reviewAnswers: MinistryReviewAnswer[];
}
