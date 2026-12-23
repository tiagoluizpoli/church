import type { DocReply } from './doc-reply';

/**
 * A Pix Automático authorization (200), as its create and its read answer
 * it; the create adds the immediate QR code's `payload` and `encodedImage`.
 * `id`, `status`, `contractId`, `customerId`, the dates and the QR code are
 * overwritten with the authorization served. Written from the pages' field
 * lists: ticket 11 (#1795) replaces it with a sandbox recording.
 */
export const pixAutomaticAuthorizationReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/criar-uma-autorizacao-pix-automatico',
    'https://docs.asaas.com/reference/recuperar-uma-unica-autorizacao-pix-automatico',
    'https://docs.asaas.com/reference/listar-autorizacoes-pix-automatico',
    'https://docs.asaas.com/reference/cancelar-uma-autorizacao-pix-automatico',
  ],
  status: 200,
  body: {
    id: '1a2b3c4d-0000-4000-8000-00000000a001',
    status: 'CREATED',
    frequency: 'MONTHLY',
    contractId: 'contrato-123',
    customerId: 'cus_000005219613',
    startDate: '2025-06-01',
    finishDate: null,
    value: null,
    minLimitValue: null,
    description: null,
    paymentCreationMode: 'MANUAL',
    retryPolicy: 'ALLOW_THREE_IN_SEVEN_DAYS',
    payload:
      '00020101021226730014br.gov.bcb.pix2551pix-h.asaas.com/pixqrcode/rec/aut_76575613967995145204000053039865802BR5905ASAAS6009Joinville63045E7A',
    encodedImage:
      'iVBORw0KGgoAAAANSUhEUgAAAMgAAADICAYAAACtWK6eAAAAAXNSR0IArs4c6QAAFIBJREFUeF7t3dt',
  },
};
