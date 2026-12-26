import type { PersonDataDeclaration } from '@/modules/core/domain/person-data/person-data-declaration';

/**
 * Billing's tables: platform data and Church facts. A Terms acceptance keeps
 * its version and time when the User who accepted is deleted, as the Church's
 * proof (ADR-0027). The Billing Profile holds a payer's name and document,
 * maybe a User's own CPF (a treasurer paying as themselves), but links to no
 * User or Person: an account deletion does not reach it, and it goes with its
 * Church (spec #1551).
 * The fake payment provider's tables hold no payer name or document and link
 * to no Person (spec #1551 section 5). A Bill snapshots its payer the same
 * way, maybe a User paying under their own CPF, with no link to a User or
 * Person, so an account deletion does not reach it (spec #1551 section 3).
 * The provider customer, charge, payment hint, clean-up and Pix Automático
 * authorization rows hold only provider references and event types, never a
 * name, a document or a webhook's payload, and link to no Person (spec #1551
 * sections 6, 7, 8, 11). A Service Invoice's row and the fake's hold provider
 * references, states and times, never the payer, a refusal's text or the PDF
 * link (spec #1553 section 4).
 */
export const BILLING_PERSON_DATA: PersonDataDeclaration = {
  module: 'billing',
  tables: [
    {
      table: 'billing_profile',
      mark: 'stays',
      // A payer's name and CPF or CNPJ, maybe a User's own: no link to a Person.
      columns: { stays: ['legal_name', 'document', 'email'] },
    },
    { table: 'fake_provider_authorization', mark: 'stays' },
    { table: 'fake_provider_charge', mark: 'stays' },
    { table: 'fake_provider_customer', mark: 'stays' },
    { table: 'fake_provider_event', mark: 'stays' },
    { table: 'fake_provider_invoice', mark: 'stays' },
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
    {
      table: 'bill',
      mark: 'stays',
      // The payer snapshot: a name and CPF or CNPJ, maybe a User's own. The Bill
      // outlives its Church (Q24), hidden, for our books until the accountant's
      // period ends; deleting it after that is not B3's (#1545).
      columns: {
        stays: [
          'church_name',
          'payer_legal_name',
          'payer_document',
          'payer_email',
        ],
      },
    },
    { table: 'bill_line', mark: 'stays' },
    { table: 'billed_month', mark: 'stays' },
    // A Courtesy's days and notice mark: no person data (spec #1554).
    { table: 'courtesy_period', mark: 'stays' },
    { table: 'payment_history', mark: 'stays' },
    { table: 'provider_customer', mark: 'stays' },
    { table: 'charge', mark: 'stays' },
    { table: 'payment_hint', mark: 'stays' },
    { table: 'service_invoice', mark: 'stays' },
    { table: 'provider_clean_up', mark: 'stays' },
    { table: 'grace_timeline', mark: 'stays' },
    { table: 'debt_reminder', mark: 'stays' },
    { table: 'pix_automatic_authorization', mark: 'stays' },
  ],
};
