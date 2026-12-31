import { calendarDaySchema } from '@lunalabs/time';
import { z } from 'zod';

export const billPaymentParamsSchema = z.object({
  billId: z.uuid(),
});

export const billReceiptResponseSchema = z.object({
  billId: z.uuid(),
  /** The provider's receipt, asked for now: open it at once, never keep it. */
  receiptUrl: z.string(),
});

export const billPaymentResponseSchema = z.object({
  billId: z.uuid(),
  /** The company that handles this Bill's charge: whoever pays is told its name. */
  provider: z.enum(['asaas', 'fake']),
  /** What the payer pays, in centavos: the Bill's total. */
  totalCentavos: z.number().int(),
  pix: z.object({
    /** Pix "copia e cola". */
    copyPaste: z.string(),
    /** The QR code, a PNG in base64. */
    qrImagePngBase64: z.string(),
  }),
  /** Null for a Pix-only charge: one paid by Pix Automático. */
  boleto: z
    .object({
      /** The boleto's digitable line. */
      line: z.string(),
      pdfUrl: z.string().nullable(),
      /** The last day it can be paid; past it, the charge is replaced. */
      validUntil: calendarDaySchema,
    })
    .nullable(),
  /** The provider's page to pay by card, when it has one. */
  cardPageUrl: z.string().nullable(),
});
