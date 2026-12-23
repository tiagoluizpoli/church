import type { DocReply } from './doc-reply';

/** Removing a customer (200). `id` is overwritten with the removed one. */
export const customerDeletedReply: DocReply = {
  pages: ['https://docs.asaas.com/reference/remover-cliente'],
  status: 200,
  body: { deleted: true, id: 'cus_000005401844' },
};
