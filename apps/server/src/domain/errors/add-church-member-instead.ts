import { DomainError } from '@lunalabs/building-blocks';

/** Ministry Invitations are paired-only (ADR-0019): a Church Member is added, not invited. */
export class AddChurchMemberInsteadError extends DomainError {
  readonly code = 'ADD_CHURCH_MEMBER_INSTEAD' as const;

  constructor() {
    super('Invitee already holds Church Membership; add them to the Ministry');
  }
}
