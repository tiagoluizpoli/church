import type { DocReply } from './doc-reply';

/**
 * A Pix Automático payment instruction (200): what the payer's bank was
 * told to settle for a charge. `id`, `status`, `dueDate`, `paymentId` and
 * `retryAttempt` are overwritten with the instruction served. Written from
 * the pages' field lists: ticket 11 (#1795) replaces it with a sandbox
 * recording.
 */
export const pixAutomaticInstructionReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/recuperar-uma-unica-instrucao-de-pagamento-pix-automatico',
    'https://docs.asaas.com/reference/listar-instrucoes-de-pagamento-pix-automatico',
    'https://docs.asaas.com/reference/criar-retentativa-de-instrucao-de-pagamento-pix-automatico',
  ],
  status: 200,
  body: {
    id: '5e6f7a8b-0000-4000-8000-00000000b001',
    status: 'AWAITING_REQUEST',
    dueDate: '2025-07-10',
    paymentId: 'pay_080225913252',
    retryAttempt: null,
    endToEndIdentifier: null,
    authorizationId: '1a2b3c4d-0000-4000-8000-00000000a001',
  },
};
