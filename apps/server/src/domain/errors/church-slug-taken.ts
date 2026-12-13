import { DomainError } from '@church/building-blocks';

export class ChurchSlugTakenError extends DomainError {
  readonly code = 'CHURCH_SLUG_TAKEN' as const;

  constructor(slug: string) {
    super(`Church slug "${slug}" is already taken.`);
  }
}
