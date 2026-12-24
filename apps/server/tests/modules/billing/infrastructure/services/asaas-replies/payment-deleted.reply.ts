import type { DocReply } from './doc-reply';

/**
 * Removing a charge (200), a second time included. Recorded from the sandbox on 2026-12-24.
 * `id` is overwritten with the removed one.
 */
export const paymentDeletedReply: DocReply = {
  pages: ['https://docs.asaas.com/reference/excluir-cobranca'],
  status: 200,
  body: { deleted: true, id: 'pay_0_a1b2c3d4e5f6g7' },
};
