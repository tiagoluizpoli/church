import { z } from 'zod';

export const serviceInvoiceParamsSchema = z.object({
  billId: z.uuid(),
});

export const serviceInvoiceDownloadResponseSchema = z.object({
  billId: z.uuid(),
  /** The provider's PDF, asked for now: open it at once, never keep it. */
  pdfUrl: z.string(),
});
