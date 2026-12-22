import type { PersonDataDeclaration } from '@/modules/core/domain/person-data/person-data-declaration';

/** Billing's tables: platform data and Church facts, about no Person. */
export const BILLING_PERSON_DATA: PersonDataDeclaration = {
  module: 'billing',
  tables: [
    { table: 'module_trial', mark: 'stays' },
    { table: 'price_table', mark: 'stays' },
  ],
};
