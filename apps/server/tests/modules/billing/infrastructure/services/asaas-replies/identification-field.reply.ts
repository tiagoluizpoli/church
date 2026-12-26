import type { DocReply } from './doc-reply';

/**
 * A charge's boleto line (200). Shape recorded from the sandbox on
 * 2026-12-24; a real line names the account, so the digits are the
 * documentation example's.
 */
export const identificationFieldReply: DocReply = {
  pages: ['https://docs.asaas.com/reference/obter-linha-digitavel-do-boleto'],
  status: 200,
  body: {
    identificationField: '00190000090275928800021932978170187890000005000',
    nossoNumero: '00006543',
    barCode: '00191878900000050000000002759288002193297817',
  },
};
