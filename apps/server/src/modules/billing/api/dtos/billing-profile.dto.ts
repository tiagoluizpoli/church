import { instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import { BRAZILIAN_UFS } from '@/modules/core/domain/church-address';
import { LEGAL_NAME_MAX } from '@/modules/core/domain/church-legal-profile';

const STREET_MAX = 120;
const NUMBER_MAX = 20;
const COMPLEMENT_MAX = 60;
const NEIGHBORHOOD_MAX = 80;
const CITY_MAX = 80;
const EMAIL_MAX = 254;
/** Room for a masked CNPJ (18) with spaces around it. */
const DOCUMENT_MAX = 32;

const requiredText = (max: number) => z.string().trim().min(1).max(max);

export const billingDocumentTypeSchema = z.enum(['cpf', 'cnpj']);

const addressFields = {
  street: requiredText(STREET_MAX),
  /** 's/n' when the place has no number. */
  number: requiredText(NUMBER_MAX),
  complement: z.string().trim().max(COMPLEMENT_MAX).nullable(),
  bairro: requiredText(NEIGHBORHOOD_MAX),
  city: requiredText(CITY_MAX),
  uf: z.enum(BRAZILIAN_UFS),
};

export const saveBillingProfileBodySchema = z.object({
  legalName: requiredText(LEGAL_NAME_MAX),
  documentType: billingDocumentTypeSchema,
  /** A CPF or CNPJ; a mask and lowercase letters are accepted. */
  document: z.string().trim().min(1).max(DOCUMENT_MAX),
  email: z.string().trim().toLowerCase().max(EMAIL_MAX).email(),
  address: z.object({
    ...addressFields,
    complement: addressFields.complement.transform((value) => value || null),
    /** 8 digits; the dash is accepted. */
    cep: z
      .string()
      .trim()
      .transform((value) => value.replace('-', ''))
      .pipe(z.string().regex(/^\d{8}$/)),
  }),
});

export const billingProfileResponseSchema = z.object({
  /** False while none is saved: every field is then the prefill from the Church's Legal Profile and Main Address, null where Core knows nothing. */
  saved: z.boolean(),
  /** Whether a paid Module is on in the Church: with nothing saved, Faturamento asks for the Billing Profile. */
  paidModuleOn: z.boolean(),
  /** True with nothing saved while a Courtesy waits for its ending notice: the missing-profile alert waits too. */
  courtesyHidesAlert: z.boolean(),
  /** When it was last saved; null while not saved. */
  savedAt: instantSchema.nullable(),
  legalName: z.string().nullable(),
  documentType: billingDocumentTypeSchema.nullable(),
  /** Uppercase, no mask. */
  document: z.string().nullable(),
  email: z.string().nullable(),
  address: z
    .object({
      street: z.string(),
      number: z.string(),
      complement: z.string().nullable(),
      bairro: z.string(),
      city: z.string(),
      uf: z.enum(BRAZILIAN_UFS),
      /** 8 digits; null only in a prefill whose Main Address has none. */
      cep: z.string().nullable(),
    })
    .nullable(),
});
