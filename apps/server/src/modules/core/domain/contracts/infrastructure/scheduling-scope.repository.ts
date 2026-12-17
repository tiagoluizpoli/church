import type { ChurchAccessLevel } from '../../authority/types';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';

export interface ListSchedulingScopesInput {
  userId: UserId;
  churchIds: ChurchId[];
}

/** What decides one User's scheduling access in one Church they belong to. */
export interface SchedulingScope {
  churchId: ChurchId;
  churchAccessLevel: ChurchAccessLevel;
  /** Their active Volunteer profile leads a Ministry there that is not archived. */
  leadsMinistry: boolean;
}

/**
 * Reads the scheduling facts a caller hands to `AuthorityService`: a User's
 * scheduling scope per Church. Does not itself decide anything — decision-making lives in
 * `AuthorityService`.
 */
export interface SchedulingScopeRepository {
  /** One read for every Church; a Church without the User's membership is absent. */
  listSchedulingScopes(
    input: ListSchedulingScopesInput,
  ): Promise<SchedulingScope[]>;
}
