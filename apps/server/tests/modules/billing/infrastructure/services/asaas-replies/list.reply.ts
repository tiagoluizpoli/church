import type { DocReply } from './doc-reply';

/**
 * Every list reply's envelope (200), recorded from the sandbox on
 * 2026-12-24. `data`, `hasMore`, `totalCount`,
 * `limit` and `offset` are overwritten with the page served.
 */
export const listReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/listagem-e-paginacao',
    'https://docs.asaas.com/reference/listar-cobrancas',
    'https://docs.asaas.com/reference/listar-clientes',
    'https://docs.asaas.com/reference/recuperar-notificacoes-de-um-cliente',
  ],
  status: 200,
  body: {
    object: 'list',
    hasMore: false,
    totalCount: 2,
    limit: 10,
    offset: 0,
    data: [],
  },
};
