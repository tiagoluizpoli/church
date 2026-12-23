import type { DocReply } from './doc-reply';

/** A charge's boleto line (200). */
export const identificationFieldReply: DocReply = {
  pages: ['https://docs.asaas.com/reference/obter-linha-digitavel-do-boleto'],
  status: 200,
  body: {
    identificationField: '00190000090275928800021932978170187890000005000',
    nossoNumero: '6543',
    barCode: '00191878900000050000000002759288002193297817',
  },
};
