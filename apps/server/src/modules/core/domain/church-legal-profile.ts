import { z } from 'zod';
import { isValidCnpj } from './cnpj';

export const LEGAL_PROFILE_FIELD_CODES = [
  'LEGAL_NAME_REQUIRED',
  'LEGAL_NAME_TOO_LONG',
  'CNPJ_REQUIRED',
  'CNPJ_INVALID',
  'CNPJ_TAKEN',
] as const;
export type LegalProfileFieldCode = (typeof LEGAL_PROFILE_FIELD_CODES)[number];

export const LEGAL_NAME_MAX = 150;
/** Bare or with its whole mask, in capitals or not; `isValidCnpj` checks the rest. */
const TYPED_CNPJ =
  /^([0-9A-Z]{14}|[0-9A-Z]{2}\.[0-9A-Z]{3}\.[0-9A-Z]{3}\/[0-9A-Z]{4}-\d{2})$/i;

/** The Church Legal Profile as stored; the CNPJ is its 14 characters, in capitals. */
export interface ChurchLegalProfile {
  legalName: string;
  cnpj: string;
  isPublic: boolean;
}

/** A CNPJ, mask and small letters accepted, check digits validated; stored in capitals, no mask. */
export const cnpjSchema = z
  .string()
  .transform((value) => value.trim())
  .pipe(z.string().regex(TYPED_CNPJ, 'CNPJ_INVALID'))
  .transform((value) => value.replace(/[./-]/g, '').toUpperCase())
  .refine((cnpj) => isValidCnpj({ cnpj }), 'CNPJ_INVALID');

function blankToNull(value: string | null | undefined): string | null {
  return value?.trim().replace(/\s+/g, ' ') || null;
}

/**
 * The legal profile of a save: both fields blank means none; one without the
 * other is refused on the blank one.
 */
export const legalProfileSchema = z
  .object({
    legalName: z.string().nullish().transform(blankToNull),
    cnpj: z.string().nullish().transform(blankToNull),
    isPublic: z.boolean(),
  })
  .transform((value, context): ChurchLegalProfile | null => {
    const { legalName, cnpj, isPublic } = value;
    if (!legalName && !cnpj) return null;
    if (!legalName) {
      context.addIssue({
        code: 'custom',
        path: ['legalName'],
        message: 'LEGAL_NAME_REQUIRED',
      });
    } else if (legalName.length > LEGAL_NAME_MAX) {
      context.addIssue({
        code: 'custom',
        path: ['legalName'],
        message: 'LEGAL_NAME_TOO_LONG',
      });
    }
    const document = cnpj ? cnpjSchema.safeParse(cnpj) : undefined;
    if (!document) {
      context.addIssue({
        code: 'custom',
        path: ['cnpj'],
        message: 'CNPJ_REQUIRED',
      });
    } else if (!document.success) {
      context.addIssue({
        code: 'custom',
        path: ['cnpj'],
        message: 'CNPJ_INVALID',
      });
    }
    if (!legalName || !document?.success) return z.NEVER;
    return { legalName, cnpj: document.data, isPublic };
  });
