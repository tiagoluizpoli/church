import { SOCIAL_NETWORK_KEYS } from '@church/domain-rules/social-networks';
import { m } from '@church/i18n/messages';
import type { Locale } from '@church/i18n/runtime';
import { z } from 'zod';
import {
  addressReplacementsSchema,
  BRAZILIAN_UFS,
  CHURCH_ADDRESS_MAX,
  ChurchAddressesRefused,
  type ChurchAddressRefusal,
  churchAddressesSchema,
  PIN_SOURCES,
} from '../../domain/church-address';
import {
  CHURCH_CONTACT_KINDS,
  CHURCH_CONTACT_PHONE_TYPES,
  CONTACTS_MAX,
  churchContactSchema,
} from '../../domain/church-contact';
import { legalProfileSchema } from '../../domain/church-legal-profile';
import {
  accentColorSchema,
  CHURCH_SETTINGS_FIELD_CODES,
  type ChurchSettingsFieldCode,
  churchNameSchema,
  churchSlugSchema,
  churchWebsiteSchema,
} from '../../domain/church-settings';
import { contactGroupOrderSchema } from '../../domain/contact-group';
import { ChurchLegalDocumentTakenError } from '../../domain/errors/church-legal-document-taken';
import { ChurchSettingsTakenError } from '../../domain/errors/church-settings-taken';
import { ChurchSlugTakenError } from '../../domain/errors/church-slug-taken';
import { socialLinksSchema } from '../../domain/social-link';
import { idSchema } from './id.dto';
import { errorResponseSchema } from '@/shared/api/dtos/error-response.dto';
import type { ErrorMessage } from '@/shared/api/utils/error-table.types';

const churchContactResponseSchema = z.object({
  kind: z.enum(CHURCH_CONTACT_KINDS),
  phoneType: z.enum(CHURCH_CONTACT_PHONE_TYPES).nullable(),
  value: z.string(),
  description: z.string().nullable(),
  isWhatsApp: z.boolean(),
  isPublic: z.boolean(),
  group: z.string().nullable(),
});

const churchAddressResponseSchema = z.object({
  id: z.string(),
  label: z.string().nullable(),
  street: z.string(),
  number: z.string(),
  complement: z.string().nullable(),
  bairro: z.string(),
  city: z.string(),
  uf: z.enum(BRAZILIAN_UFS),
  cep: z.string().nullable(),
  country: z.literal('BR'),
  isPublic: z.boolean(),
  isMain: z.boolean(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  pinSource: z.enum(PIN_SOURCES).nullable(),
  placeId: z.string().nullable(),
});

const socialLinkResponseSchema = z.object({
  url: z.string(),
  /** Detected from the URL on save. */
  network: z.enum(SOCIAL_NETWORK_KEYS),
  description: z.string().nullable(),
  group: z.string().nullable(),
});

const legalProfileResponseSchema = z.object({
  legalName: z.string(),
  /** The 14 characters, letters in capitals, no mask. */
  cnpj: z.string(),
  isPublic: z.boolean(),
});

export const churchSettingsResponseSchema = z.object({
  name: z.string(),
  slug: z.string(),
  website: z.string().nullable(),
  accentColor: z.string().nullable(),
  addresses: z.array(churchAddressResponseSchema),
  socialLinks: z.array(socialLinkResponseSchema),
  legalProfile: legalProfileResponseSchema.nullable(),
  /** Object-storage key of the logo (re-applied by *Desfazer*). */
  logoKey: z.string().nullable(),
  /** Anonymous URL of the logo, built from its key. */
  logoUrl: z.string().nullable(),
  /** Church Contacts in the admin's order. */
  contacts: z.array(churchContactResponseSchema),
  /** Contact Group names in display order; ungrouped rows ("Da igreja") come first and are not listed. */
  contactGroups: z.array(z.string()),
  /** The web origin the public `…/slug` address is shown under. */
  publicOrigin: z.string(),
});

/** The whole set of Church Settings, validated by the domain value objects. */
export const updateChurchSettingsBodySchema = z.object({
  name: churchNameSchema.describe(
    'Required. Trimmed, inner spaces collapsed, 2–80 characters.',
  ),
  slug: churchSlugSchema
    .optional()
    .describe(
      'Church Slug: 3–63 characters, lower-case letters, digits and single hyphens, not reserved, not taken. Omitted, the slug stays.',
    ),
  website: churchWebsiteSchema.describe(
    'https:// only; a bare domain gets it prepended; empty or null clears it; at most 2048 characters.',
  ),
  accentColor: accentColorSchema.describe(
    '#rrggbb, or null for the app default.',
  ),
  contacts: z
    .array(churchContactSchema)
    .max(CONTACTS_MAX, 'CONTACTS_TOO_MANY')
    .describe(
      'Every Church Contact in order; the whole list replaces the stored one. Phones validated as allowed-country numbers and stored as E.164, emails lower-cased. A refused row is reported by index, e.g. contacts.1.value.',
    ),
  contactGroups: contactGroupOrderSchema.describe(
    'Contact Group names in display order, for the `group` of contacts and links. A group is created by naming it on a row, case-insensitively one group; unlisted groups follow in first-use order; a group no row uses is deleted on save.',
  ),
  addresses: churchAddressesSchema.describe(
    'Every Church Address in display order; the whole list replaces the stored one. `id` keeps a stored address, null or absent adds one. At most one is the Main Address; the first address a Church gets becomes main, later the list must name one. Country is always BR; number is "s/n" without a number; a `placeId` is dropped when street, number or city change from the stored pick.',
  ),
  addressReplacements: addressReplacementsSchema.describe(
    'What replaces each deleted address that templates or not-yet-started Event time blocks still use: another kept address of the Church, or null for no place. Deleting such an address without an entry is refused (ADDRESS_REPLACEMENT_REQUIRED); the replacement is applied to every reference in the same save.',
  ),
  socialLinks: socialLinksSchema.describe(
    'Every Social Link in display order; the whole list replaces the stored one. Only `url` and `description` are sent: the network is detected from the URL. Supported: Instagram, YouTube, Facebook, TikTok, Spotify, X, Threads, Telegram, WhatsApp channel and group, LinkedIn, Apple Podcasts, Deezer and Kwai; a wa.me link is refused (add it as a Contact). Always public.',
  ),
  legalProfile: legalProfileSchema.describe(
    'The Church Legal Profile: `legalName` and `cnpj` (letters allowed, mask and small letters accepted, check digits validated; stored as 14 characters, in capitals) and the `isPublic` toggle (visitors see it only when true). Both blank clears the profile; one without the other is refused on the blank one. A CNPJ another Church holds is refused with a generic CNPJ_TAKEN that never names that Church.',
  ),
});

export const churchAddressUsageBodySchema = z.object({
  addressIds: z
    .array(idSchema)
    .min(1)
    .max(CHURCH_ADDRESS_MAX)
    .describe(
      'The addresses whose uses are listed together, each use once: the one being deleted and the deleted ones that chose it as their replacement.',
    ),
});

export const churchAddressUsageResponseSchema = z.object({
  templates: z
    .array(z.object({ id: z.string(), name: z.string() }))
    .describe(
      'Event Templates with a time block at any of these addresses, by name.',
    ),
  events: z
    .array(
      z.object({ id: z.string(), title: z.string(), start: z.iso.datetime() }),
    )
    .describe(
      'Events with a time block at any of these addresses that has not started, any Cycle or visibility, by start. Started blocks keep their place and are not listed.',
    ),
});

export const slugAvailabilityQuerySchema = z.object({
  slug: z.string().trim().max(200),
});

export const slugAvailabilityResponseSchema = z.object({
  status: z
    .enum(['free', 'taken', 'reserved', 'invalid', 'own_history'])
    .describe(
      'invalid: not 3–63 lower-case letters, digits and single hyphens; reserved: a platform word.',
    ),
});
/** One logo file, PNG, JPEG or WebP by its bytes, at most 5 MB. */
export const uploadChurchLogoBodySchema = z.object({ file: z.file() });

export const restoreChurchLogoBodySchema = z.object({
  key: z.string().describe('A logo key this Church used before.'),
});

export const churchSettingsFieldErrorSchema = z.object({
  /** The refused request field; a list row is addressed by index, e.g. `contacts.1.value`. */
  field: z.string(),
  code: z.enum(CHURCH_SETTINGS_FIELD_CODES),
  message: z.string(),
});
export type ChurchSettingsFieldError = z.infer<
  typeof churchSettingsFieldErrorSchema
>;

export const churchSettingsValidationErrorResponseSchema = z.object({
  error: z.literal('VALIDATION_ERROR'),
  message: z.string(),
  fieldErrors: z.array(churchSettingsFieldErrorSchema),
});

/** The 404 of a save naming an address this Church does not have, field by field like the 422. */
export const churchSettingsNotFoundErrorResponseSchema =
  errorResponseSchema.extend({
    fieldErrors: z.array(churchSettingsFieldErrorSchema).optional(),
  });

const FIELD_CODE_MESSAGES: Record<ChurchSettingsFieldCode, ErrorMessage> = {
  CHURCH_NAME_LENGTH: m.error_church_settings_name_length,
  CHURCH_WEBSITE_HTTPS_ONLY: m.error_church_settings_website_https_only,
  CHURCH_WEBSITE_INVALID: m.error_church_settings_website_invalid,
  CHURCH_WEBSITE_TOO_LONG: m.error_church_settings_website_too_long,
  ACCENT_COLOR_INVALID: m.error_church_settings_accent_color_invalid,
  ADDRESS_REQUIRED: m.error_church_settings_address_required,
  ADDRESS_TOO_LONG: m.error_church_settings_address_too_long,
  ADDRESS_UF_INVALID: m.error_church_settings_address_uf_invalid,
  ADDRESS_CEP_INVALID: m.error_church_settings_address_cep_invalid,
  ADDRESS_PIN_INVALID: m.error_church_settings_address_pin_invalid,
  ADDRESS_MAIN_MULTIPLE: m.error_church_settings_address_main_multiple,
  ADDRESS_MAIN_REQUIRED: m.error_church_settings_address_main_required,
  ADDRESS_REPLACEMENT_REQUIRED:
    m.error_church_settings_address_replacement_required,
  SOCIAL_LINK_INVALID: m.error_church_settings_social_link_invalid,
  SOCIAL_LINK_UNSUPPORTED: m.error_church_settings_social_link_unsupported,
  SOCIAL_LINK_USE_CONTACT: m.error_church_settings_social_link_use_contact,
  SOCIAL_LINK_TOO_LONG: m.error_church_settings_social_link_too_long,
  LEGAL_NAME_REQUIRED: m.error_church_settings_legal_name_required,
  LEGAL_NAME_TOO_LONG: m.error_church_settings_legal_name_too_long,
  CNPJ_REQUIRED: m.error_church_settings_cnpj_required,
  CNPJ_INVALID: m.error_church_settings_cnpj_invalid,
  CNPJ_TAKEN: m.error_church_settings_cnpj_taken,
  CHURCH_SLUG_LENGTH: m.error_church_settings_slug_length,
  CHURCH_SLUG_FORMAT: m.error_church_settings_slug_format,
  CHURCH_SLUG_RESERVED: m.error_church_settings_slug_reserved,
  CHURCH_SLUG_TAKEN: m.error_church_settings_slug_taken,
  CONTACT_PHONE_INVALID: m.error_church_settings_contact_phone_invalid,
  CONTACT_EMAIL_INVALID: m.error_church_settings_contact_email_invalid,
  CONTACT_DESCRIPTION_TOO_LONG:
    m.error_church_settings_contact_description_too_long,
  CONTACT_GROUP_TOO_LONG: m.error_church_settings_contact_group_too_long,
  CONTACTS_TOO_MANY: m.error_church_settings_contacts_too_many,
  ADDRESSES_TOO_MANY: m.error_church_settings_addresses_too_many,
  SOCIAL_LINKS_TOO_MANY: m.error_church_settings_social_links_too_many,
  INVALID: m.error_church_settings_invalid,
};

/** One request-validation issue as the zod type provider reports it. */
export interface ChurchSettingsValidationIssue {
  instancePath: string;
  message?: string;
}

interface ToFieldErrorsInput {
  issues: readonly ChurchSettingsValidationIssue[];
  locale: Locale;
}

function isFieldCode(
  value: string | undefined,
): value is ChurchSettingsFieldCode {
  return CHURCH_SETTINGS_FIELD_CODES.some((code) => code === value);
}

/** The 422 body for one refused field. */
interface ChurchSettingsFieldErrorInput {
  field: string;
  code: ChurchSettingsFieldCode;
  locale: Locale;
}

function churchSettingsFieldError({
  field,
  code,
  locale,
}: ChurchSettingsFieldErrorInput): ChurchSettingsFieldError {
  return { field, code, message: FIELD_CODE_MESSAGES[code]({}, { locale }) };
}

/** The first refusal of each field, worded in the request locale, in request order. */
export function toChurchSettingsFieldErrors({
  issues,
  locale,
}: ToFieldErrorsInput): ChurchSettingsFieldError[] {
  const errors = new Map<string, ChurchSettingsFieldError>();
  for (const issue of issues) {
    const field = issue.instancePath.replace(/^\//, '').replaceAll('/', '.');
    if (errors.has(field)) continue;
    const code = isFieldCode(issue.message) ? issue.message : 'INVALID';
    errors.set(field, churchSettingsFieldError({ field, code, locale }));
  }
  return [...errors.values()];
}

interface RefusalFieldErrorsInput {
  refusals: readonly ChurchAddressRefusal[];
  locale: Locale;
}

function churchAddressRefusalsToFieldErrors({
  refusals,
  locale,
}: RefusalFieldErrorsInput): ChurchSettingsFieldError[] {
  return refusals.map(({ field, code }) => ({
    field,
    code,
    message: FIELD_CODE_MESSAGES[code]({}, { locale }),
  }));
}

interface ChurchSettingsValidationErrorInput {
  fieldErrors: ChurchSettingsFieldError[];
  locale: Locale;
}

/** The one 422 body of a refused save: one entry per refused field. */
export function churchSettingsValidationError({
  fieldErrors,
  locale,
}: ChurchSettingsValidationErrorInput) {
  return {
    error: 'VALIDATION_ERROR' as const,
    message: m.common_validation_error({}, { locale }),
    fieldErrors,
  };
}

/** The 404 body of a save naming an address this Church does not have. */
export function churchSettingsNotFoundError({
  fieldErrors,
  locale,
}: ChurchSettingsValidationErrorInput) {
  return {
    error: 'NOT_FOUND' as const,
    message: m.error_not_found({}, { locale }),
    fieldErrors,
  };
}

interface SaveRefusalFieldErrorsInput {
  error: unknown;
  locale: Locale;
}

/** The refused fields of a save the manager turned down; undefined for any other error. */
export function saveRefusalFieldErrors({
  error,
  locale,
}: SaveRefusalFieldErrorsInput): ChurchSettingsFieldError[] | undefined {
  if (error instanceof ChurchAddressesRefused) {
    return churchAddressRefusalsToFieldErrors({
      refusals: error.refusals,
      locale,
    });
  }
  if (error instanceof ChurchLegalDocumentTakenError) {
    return [
      churchSettingsFieldError({
        field: 'legalProfile.cnpj',
        code: 'CNPJ_TAKEN',
        locale,
      }),
    ];
  }
  if (error instanceof ChurchSettingsTakenError) {
    return [
      churchSettingsFieldError({
        field: 'slug',
        code: 'CHURCH_SLUG_TAKEN',
        locale,
      }),
      churchSettingsFieldError({
        field: 'legalProfile.cnpj',
        code: 'CNPJ_TAKEN',
        locale,
      }),
    ];
  }
  if (error instanceof ChurchSlugTakenError) {
    return [
      churchSettingsFieldError({
        field: 'slug',
        code: 'CHURCH_SLUG_TAKEN',
        locale,
      }),
    ];
  }
  return undefined;
}
