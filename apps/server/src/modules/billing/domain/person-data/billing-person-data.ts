import type { PersonDataDeclaration } from '@/modules/core/domain/person-data/person-data-declaration';

/**
 * Billing's tables: platform data and Church facts. A Terms acceptance keeps
 * its version and time when the User who accepted is deleted, as the Church's
 * proof (ADR-0027). The Billing Profile holds a payer's name and document,
 * maybe a CPF that is no User's, and links to no User or Person: nobody's
 * account deletion reaches it, and it goes with its Church (spec #1551).
 * The fake payment provider's tables hold no payer name or document and link
 * to no Person (spec #1551 section 5).
 */
export const BILLING_PERSON_DATA: PersonDataDeclaration = {
  module: 'billing',
  tables: [
    {
      table: 'billing_profile',
      mark: 'stays',
      // A payer's name and CPF or CNPJ, no User's: no link to a Person.
      columns: { stays: ['legal_name', 'document', 'email'] },
    },
    { table: 'fake_provider_charge', mark: 'stays' },
    { table: 'fake_provider_customer', mark: 'stays' },
    { table: 'fake_provider_event', mark: 'stays' },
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
