import { jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * Operator-edited runtime configuration, one row per `code`. Edited directly
 * in the environment database; read when needed, never cached. The codes
 * are `email_delivery_mode`, `ownership_transfer_wait`,
 * `module_turn_off_max_wait`, `billing_grace_period_days`,
 * `billing_invoices_from` and `billing_invoice_tax_values`. The server itself
 * writes `billing_switch` as it starts (#1912).
 */
export const runtimeConfiguration = pgTable('runtime_configuration', {
  code: text('code').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});
