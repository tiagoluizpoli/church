import type { AppConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';

/**
 * What a deleted person's name reads as, wherever a notice or message names
 * them (spec #1545, section 8).
 */
// shortcut: one label in the default locale, as every recipient reads that locale; per-person language would render it per row.
export function deletedPersonName(
  config: Pick<AppConfig, 'defaultLocale'>,
): string {
  return m.person_deleted_account({}, { locale: config.defaultLocale });
}
