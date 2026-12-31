import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { church } from '../core/church';

/**
 * Who pays a Church's Bills (spec #1551, section 2): one per Church, saved on
 * purpose by the Owner or Finance, never written by itself. It links to no
 * User or Person: who saved it and when is in `identity_audit`, without the
 * document. The document is a CPF or a CNPJ (alphanumeric allowed), stored
 * uppercase with no mask.
 */
export const billingProfile = pgTable(
  'billing_profile',
  {
    churchId: uuid('church_id')
      .primaryKey()
      .references(() => church.id, { onDelete: 'cascade' }),
    legalName: text('legal_name').notNull(),
    documentType: text('document_type').notNull(),
    document: text('document').notNull(),
    email: text('email').notNull(),
    street: text('street').notNull(),
    /** 's/n' when the place has no number. */
    number: text('number').notNull(),
    complement: text('complement'),
    bairro: text('bairro').notNull(),
    city: text('city').notNull(),
    uf: text('uf').notNull(),
    /** 8 digits. */
    cep: text('cep').notNull(),
    savedAt: timestamp('saved_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    check(
      'billing_profile_document_check',
      sql`(${table.documentType} = 'cpf' AND ${table.document} ~ '^[0-9]{11}$') OR (${table.documentType} = 'cnpj' AND ${table.document} ~ '^[0-9A-Z]{12}[0-9]{2}$')`,
    ),
    check('billing_profile_cep_check', sql`${table.cep} ~ '^[0-9]{8}$'`),
  ],
);
