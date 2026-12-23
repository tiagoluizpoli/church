import type { DocReply } from './doc-reply';

/** Removing a charge (200). `id` is overwritten with the removed one. */
export const paymentDeletedReply: DocReply = {
  pages: ['https://docs.asaas.com/reference/excluir-cobranca'],
  status: 200,
  body: { deleted: true, id: 'pay_pCczZjBBr6RL' },
};
