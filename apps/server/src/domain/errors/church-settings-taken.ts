import { DomainError } from '@lunalabs/building-blocks';

/** Both the requested slug and the CNPJ are held by another Church: one save reports both. */
export class ChurchSettingsTakenError extends DomainError {
  readonly code = 'CHURCH_SETTINGS_TAKEN' as const;

  constructor() {
    super('The Church Slug and the legal document are already registered.');
  }
}
