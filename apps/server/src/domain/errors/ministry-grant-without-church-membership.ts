import { DomainError } from '@lunalabs/building-blocks';

/** A Ministry is never granted to someone who is not a member of its Church (#1576). */
export class MinistryGrantWithoutChurchMembershipError extends DomainError {
  readonly code = 'MINISTRY_GRANT_WITHOUT_CHURCH_MEMBERSHIP' as const;

  constructor() {
    super('A Ministry is never granted without Church Membership');
  }
}
