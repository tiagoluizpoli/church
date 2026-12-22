import type { PersonDataDeclaration } from '@/modules/core/domain/person-data/person-data-declaration';

/** Billing's tables: the Price Table is platform data, about no Person. */
export const BILLING_PERSON_DATA: PersonDataDeclaration = {
  module: 'billing',
  tables: [{ table: 'price_table', mark: 'stays' }],
};
