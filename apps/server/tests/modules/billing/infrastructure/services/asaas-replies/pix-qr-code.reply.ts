import type { DocReply } from './doc-reply';

/**
 * A charge's Pix QR code (200). `encodedImage` is the example's first bytes
 * only (the PNG header); the adapter passes it through untouched.
 */
export const pixQrCodeReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/obter-qr-code-para-pagamentos-via-pix',
  ],
  status: 200,
  body: {
    encodedImage:
      'iVBORw0KGgoAAAANSUhEUgAAAMgAAADICAYAAACtWK6eAAAAAXNSR0IArs4c6QAAFIBJREFUeF7t3dt',
    payload:
      '00020101021226730014br.gov.bcb.pix2551pix-h.asaas.com/pixqrcode/cobv/pay_76575613967995145204000053039865802BR5905ASAAS6009Joinville61088922827162070503***63045E7A',
    expirationDate: '2022-06-24 23:59:59',
    description: 'Churrasco',
  },
};
