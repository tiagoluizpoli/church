import type { PersonDataDeclaration } from '@/modules/core/domain/person-data/person-data-declaration';

/**
 * Billing's tables: platform data and Church facts. A Terms acceptance keeps
 * its version and time when the User who accepted is deleted, as the Church's
 * proof (ADR-0027).
 */
export const BILLING_PERSON_DATA: PersonDataDeclaration = {
  module: 'billing',
  tables: [
    { table: 'member_count', mark: 'stays' },
    { table: 'module_trial', mark: 'stays' },
    { table: 'price_table', mark: 'stays' },
    {
      table: 'terms_acceptance',
      mark: 'anonymise',
      columns: { anonymise: ['accepted_by_id'], stays: ['version'] },
    },
    { table: 'terms_notice', mark: 'stays' },
    { table: 'terms_version', mark: 'stays' },
  ],
};
