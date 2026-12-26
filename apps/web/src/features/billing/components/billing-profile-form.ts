import type {
  AddressLineInput,
  BillingProfileDraft,
  BodyOfInput,
  DraftOfInput,
  MaskedDocumentInput,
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
    document: profile.document ?? '',
    email: profile.email ?? '',
    street: address?.street ?? '',
    number: address?.number ?? '',
    complement: address?.complement ?? '',
    bairro: address?.bairro ?? '',
    city: address?.city ?? '',
    uf: address?.uf ?? '',
    cep: address?.cep ?? '',
  };
}

const digitsOf = (value: string) => value.replace(/\D/g, '');

/** The body to save, or null while a required field is empty. */
export function bodyOf({ draft }: BodyOfInput): SaveBillingProfileBody | null {
  const { documentType, uf } = draft;
  const required = [
    draft.legalName,
    draft.document,
    draft.email,
    draft.street,
    draft.number,
    draft.bairro,
    draft.city,
  ];
  if (documentType === '' || uf === '') return null;
  if (required.some((value) => value.trim() === '')) return null;
  if (digitsOf(draft.cep).length !== CEP_DIGITS) return null;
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
  const postal = cep ? `${cep.slice(0, 5)}-${cep.slice(5)}` : null;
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
