import { m } from '@church/i18n/messages';
import type {
  AddressLineInput,
  BillingProfileDraft,
  BodyOfInput,
  DraftOfInput,
  MaskedDocumentInput,
  MissingFieldsInput,
} from './billing-profile.types';
import type { SaveBillingProfileBody } from '@/infrastructure/api/churchAPI.schemas';
import { formatCnpj } from '@/shared/church-settings/church-settings-format';

const CEP_DIGITS = 8;

/** The dialog's starting fields: the saved profile, or the prefill. */
export function draftOf({ profile }: DraftOfInput): BillingProfileDraft {
  const { address } = profile;
  return {
    legalName: profile.legalName ?? '',
    documentType: profile.documentType ?? '',
    document: profile.document
      ? maskedDocument({ document: profile.document })
      : '',
    email: profile.email ?? '',
    street: address?.street ?? '',
    number: address?.number ?? '',
    complement: address?.complement ?? '',
    bairro: address?.bairro ?? '',
    city: address?.city ?? '',
    uf: address?.uf ?? '',
    cep: address?.cep ? maskedCep(address.cep) : '',
  };
}

const maskedCep = (cep: string) => `${cep.slice(0, 5)}-${cep.slice(5)}`;

const digitsOf = (value: string) => value.replace(/\D/g, '');

/** The labels of the required fields still to fill, in the form's order. */
export function missingFields({ draft }: MissingFieldsInput): string[] {
  const required = [
    [m.billing_profile_legal_name(), draft.legalName],
    [m.billing_profile_document_type(), draft.documentType],
    [m.billing_profile_document(), draft.document],
    [m.billing_profile_email(), draft.email],
    [m.church_settings_address_street(), draft.street],
    [m.church_settings_address_number(), draft.number],
    [m.church_settings_address_bairro(), draft.bairro],
    [m.church_settings_address_city(), draft.city],
    [m.church_settings_address_uf(), draft.uf],
  ] as const;
  const missing: string[] = required
    .filter(([, value]) => value.trim() === '')
    .map(([label]) => label);
  if (digitsOf(draft.cep).length !== CEP_DIGITS) {
    missing.push(m.church_settings_address_cep());
  }
  return missing;
}

/** The body to save, or null while a required field is empty. */
export function bodyOf({ draft }: BodyOfInput): SaveBillingProfileBody | null {
  const { documentType, uf } = draft;
  if (documentType === '' || uf === '') return null;
  if (missingFields({ draft }).length > 0) return null;
  return {
    legalName: draft.legalName.trim(),
    documentType,
    document: draft.document.trim(),
    email: draft.email.trim(),
    address: {
      street: draft.street.trim(),
      number: draft.number.trim(),
      complement: draft.complement.trim() || null,
      bairro: draft.bairro.trim(),
      city: draft.city.trim(),
      uf,
      cep: digitsOf(draft.cep),
    },
  };
}

/** "Rua das Flores, 120, Sala 2 · Centro · Campinas/SP · 13010-001". */
export function addressLine({ address }: AddressLineInput): string {
  const {
    street,
    number,
    complement,
    bairro: neighborhood,
    city,
    uf,
    cep,
  } = address;
  const place = [street, number, complement].filter(Boolean).join(', ');
  const postal = cep ? maskedCep(cep) : null;
  return [place, neighborhood, `${city}/${uf}`, postal]
    .filter(Boolean)
    .join(' · ');
}

/** A document as people read it: the CPF and CNPJ masks. */
export function maskedDocument({ document }: MaskedDocumentInput): string {
  if (document.length === 11) {
    return document.replace(/^(.{3})(.{3})(.{3})(.{2})$/, '$1.$2.$3-$4');
  }
  return formatCnpj({ cnpj: document });
}
