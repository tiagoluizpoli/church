import type { DocReply } from './doc-reply';

/** A charge for a customer Asaas doesn't know (400). Recorded from the sandbox on 2026-12-24. */
export const badRequestReply: DocReply = {
  pages: ['https://docs.asaas.com/reference/criar-nova-cobranca'],
  status: 400,
  body: {
    errors: [
      {
        code: 'invalid_customer',
        description: 'Customer inválido ou não informado.',
      },
    ],
  },
};

/**
 * Something the charge's state doesn't allow (400): removing a paid one, or
 * asking a paid or removed one for its Pix code. Recorded from the sandbox on 2026-12-24.
 */
export const invalidActionReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/excluir-cobranca',
    'https://docs.asaas.com/reference/obter-qr-code-para-pagamentos-via-pix',
  ],
  status: 400,
  body: {
    errors: [
      {
        code: 'invalid_action',
        description: 'Esta cobrança não pode mais ser paga.',
      },
    ],
  },
};

/** Changing a removed customer (400). Recorded from the sandbox on 2026-12-24. */
export const removedCustomerReply: DocReply = {
  pages: ['https://docs.asaas.com/reference/atualizar-cliente-existente'],
  status: 400,
  body: {
    errors: [
      {
        code: 'invalid_object',
        description:
          'O cliente [1] não pode ser atualizado: Cliente excluído, não é possível fazer alterações.',
      },
    ],
  },
};

/** A wrong key (401). Recorded from the sandbox on 2026-12-24. */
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

/** Something Asaas doesn't know (404), with an empty body. Recorded from the sandbox on 2026-12-24. */
export const notFoundReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/recuperar-uma-unica-cobranca',
    'https://docs.asaas.com/reference/recuperar-um-unico-cliente',
    'https://docs.asaas.com/reference/remover-cliente',
  ],
  status: 404,
  body: null,
};
