import type { ChurchId } from '../../branded-ids/church-id';

declare const ministryRowConditionBrand: unique symbol;
/** A condition on the outer query's Ministry row, built and read by infrastructure. */
export type MinistryRowCondition = {
  readonly [ministryRowConditionBrand]: never;
};

export interface MinistryNeedsReviewInput {
  churchId: ChurchId;
}

/**
 * The Ministries list "needs review" extension point (ADR-0022): a Module's
 * condition for a Ministry row needing review. Core puts the answers, any one
 * of which flags the row while its Module is on, into its own single list query for the column, the
 * `review` count and the `status=review` filter.
 */
export interface MinistryReviewAnswer {
  /** The Module that answers; off, it flags nothing. */
  readonly module: string;
  needsReview(input: MinistryNeedsReviewInput): MinistryRowCondition;
}
