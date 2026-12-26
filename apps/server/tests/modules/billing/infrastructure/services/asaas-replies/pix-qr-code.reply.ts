import type { DocReply } from './doc-reply';

/**
 * A charge's Pix QR code (200). Recorded from the sandbox on 2026-12-24. A real payload and
 * image name the account holder, so the payload is rebuilt with an invented
 * one and `encodedImage` is the documentation example's first bytes.
 */
export const pixQrCodeReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/obter-qr-code-para-pagamentos-via-pix',
  ],
  status: 200,
  body: {
    success: true,
    encodedImage:
      'iVBORw0KGgoAAAANSUhEUgAAAMgAAADICAYAAACtWK6eAAAAAXNSR0IArs4c6QAAFIBJREFUeF7t3dt',
    payload:
      '00020101021226820014br.gov.bcb.pix2560pix-h.asaas.com/qr/cobv/00000000-0000-4000-8000-0000000000005204000053039865802BR5925TITULAR DA CONTA DE TESTE6005Lugar61080100100062070503***630459A1',
    expirationDate: '2027-12-29 23:59:59',
    description: 'Descricao nao informada',
  },
};
