import type {
  ChurchSettingsForm,
  ClearEditedErrorsInput,
  ContactForm,
  PaintableAccentInput,
  ToChurchSettingsFormInput,
  ToContactBodyInput,
  ToContactFormInput,
  ToSaveBodyInput,
} from '@/features/core/church-settings/church-settings-form.types';
import { groupOrder } from '@/features/core/church-settings/contact-groups';
import type { UpdateChurchSettingsBody } from '@/infrastructure/api/churchAPI.schemas';
import { formatCnpj } from '@/shared/church-settings/church-settings-format';

function toContactForm({ contact, index }: ToContactFormInput): ContactForm {
  const { kind, phoneType, value, description, isWhatsApp, isPublic, group } =
    contact;
  return {
    key: `saved-${index}`,
    type: kind === 'email' ? 'email' : (phoneType ?? 'mobile'),
    value,
    description: description ?? '',
    isWhatsApp,
    isPublic,
    group: group ?? '',
  };
}

/** The request row of an edited contact. */
export function toContactBody({ contact }: ToContactBodyInput) {
  const { type, value, description, isWhatsApp, isPublic, group } = contact;
  const isEmail = type === 'email';
  return {
    kind: isEmail ? ('email' as const) : ('phone' as const),
    phoneType: isEmail ? null : type,
    value,
    description: description || null,
    isWhatsApp: !isEmail && isWhatsApp,
    isPublic,
    group: group.trim() || null,
  };
}

export function toChurchSettingsForm({
  settings,
}: ToChurchSettingsFormInput): ChurchSettingsForm {
  return {
    name: settings.name,
    slug: settings.slug,
    website: settings.website ?? '',
    accentColor: settings.accentColor,
    addressReplacements: [],
    addresses: settings.addresses.map(
      ({ id, country: _country, ...address }) => ({
        ...address,
        id,
        key: id,
      }),
    ),
    contacts: settings.contacts.map((contact, index) =>
      toContactForm({ contact, index }),
    ),
    socialLinks: settings.socialLinks.map(
      ({ url, description, group }, index) => ({
        key: `saved-${index}`,
        url,
        description: description ?? '',
        group: group ?? '',
      }),
    ),
    contactGroups: settings.contactGroups,
    legalProfile: settings.legalProfile
      ? {
          ...settings.legalProfile,
          cnpj: formatCnpj({ digits: settings.legalProfile.cnpj }),
        }
      : { legalName: '', cnpj: '', isPublic: false },
  };
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** The typed accent when it is a complete `#rrggbb`, safe to paint with; otherwise `null`. */
export function paintableAccent({
  value,
}: PaintableAccentInput): string | null {
  return value !== null && HEX_COLOR.test(value) ? value : null;
}

/** The PUT body: the draft rows without their React keys. */
export function toSaveBody({
  form,
  slugChanged,
}: ToSaveBodyInput): UpdateChurchSettingsBody {
  const {
    slug,
    addresses,
    addressReplacements,
    contacts,
    socialLinks,
    contactGroups: _saved,
    ...rest
  } = form;
  return {
    ...rest,
    ...(slugChanged ? { slug: slug.trim() } : {}),
    addresses: addresses.map(({ key: _key, ...address }) => address),
    ...(addressReplacements.length > 0 ? { addressReplacements } : {}),
    contacts: contacts.map((contact) => toContactBody({ contact })),
    socialLinks: socialLinks.map(({ key: _key, group, ...link }) => ({
      ...link,
      group: group.trim() || null,
    })),
    contactGroups: groupOrder({ form }),
  };
}

/**
 * The errors left once `field` changed from `before` to `after`: a list keeps
 * the errors of rows that did not change; a row added, removed or a non-list
 * value clears every error of the field (rows would shift under them).
 */
export function clearEditedErrors({
  errors,
  field,
  before,
  after,
}: ClearEditedErrorsInput): Record<string, string> {
  const sameLength =
    Array.isArray(before) &&
    Array.isArray(after) &&
    before.length === after.length;
  const changedRows = sameLength
    ? after.flatMap((row, index) =>
        JSON.stringify(row) === JSON.stringify(before[index]) ? [] : [index],
      )
    : [];
  const cleared = (key: string) => {
    if (key === field) return true;
    if (!key.startsWith(`${field}.`)) return false;
    if (!sameLength) return true;
    const row = Number(key.slice(field.length + 1).split('.')[0]);
    return changedRows.includes(row);
  };
  return Object.fromEntries(
    Object.entries(errors).filter(([key]) => !cleared(key)),
  );
}
