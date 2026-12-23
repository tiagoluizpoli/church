import type { DocReply } from './doc-reply';

/** A refused request (400), as every page shows it. */
export const badRequestReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/criar-nova-cobranca',
    'https://docs.asaas.com/reference/excluir-cobranca',
  ],
  status: 400,
  body: {
    errors: [
      {
        code: 'invalid_customer',
        description: 'Customer Inválido ou não informado',
      },
    ],
  },
};

/** A missing or wrong key (401), as every page shows it. */
export const unauthorizedReply: DocReply = {
  pages: ['https://docs.asaas.com/docs/autenticação-1'],
  status: 401,
  body: {
    errors: [
      {
        code: 'invalid_access_token',
        description: 'A chave de API fornecida é inválida',
      },
    ],
  },
};

/** Something Asaas doesn't know (404, "Not found", with no example body). */
export const notFoundReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/recuperar-uma-unica-cobranca',
    'https://docs.asaas.com/reference/recuperar-um-unico-cliente',
    'https://docs.asaas.com/reference/remover-cliente',
  ],
  status: 404,
  body: {},
};
