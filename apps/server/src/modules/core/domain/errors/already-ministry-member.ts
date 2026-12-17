import { DomainError } from '@lunalabs/building-blocks';

/** The Church Member already holds an active Ministry Membership in the Ministry they would be added to. */
export class AlreadyMinistryMemberError extends DomainError {
  readonly code = 'ALREADY_MINISTRY_MEMBER' as const;

  constructor() {
    super('The Church Member is already in this Ministry');
  }
}
