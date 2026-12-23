import { z } from 'zod';

/** "Pagar e ativar": the first payment's Pix QR code, whose payment activates Pix Automático. */
export const startPixAutomaticResponseSchema = z.object({
  /** The Bill the first payment pays. */
  billId: z.uuid(),
  /** What the payer pays now, in centavos: the Bill's total. */
  totalCentavos: z.number().int(),
  pix: z.object({
    /** Pix "copia e cola". */
    copyPaste: z.string(),
    /** The QR code, a PNG in base64. */
    qrImagePngBase64: z.string(),
  }),
});
