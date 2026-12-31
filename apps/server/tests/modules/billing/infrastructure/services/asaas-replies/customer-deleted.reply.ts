import type { DocReply } from './doc-reply';

/**
 * Removing a customer (200), a second time included. Recorded from the sandbox on 2026-12-24.
 * `id` is overwritten with the removed one.
 */
export const customerDeletedReply: DocReply = {
  pages: ['https://docs.asaas.com/reference/remover-cliente'],
  status: 200,
  body: { deleted: true, id: 'cus_000000000001' },
};
