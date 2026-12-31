import type { DocReply } from './doc-reply';

/**
 * A Service Invoice just scheduled, the same on create, read, cancel and in
 * the list (200). Copied from the documentation, not recorded: the fields are
 * the reference pages', the values the example of the event page
 * (https://docs.asaas.com/docs/webhook-para-notas-fiscais). Ticket 6 (#1960)
 * records it on the sandbox. The simulated Asaas overwrites what it stores.
 */
export const invoiceReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/agendar-nota-fiscal',
    'https://docs.asaas.com/reference/recuperar-uma-nota-fiscal',
    'https://docs.asaas.com/reference/listar-notas-fiscais',
    'https://docs.asaas.com/reference/cancelar-uma-nota-fiscal',
  ],
  status: 200,
  body: {
    object: 'invoice',
    id: 'inv_000000000232',
    status: 'SCHEDULED',
    customer: 'cus_000000002750',
    payment: null,
    installment: null,
    type: 'NFS-e',
    statusDescription: null,
    serviceDescription:
      'Nota fiscal da Fatura 101940. \nDescrição dos Serviços: ANÁLISE E DESENVOLVIMENTO DE SISTEMAS',
    pdfUrl: null,
    xmlUrl: null,
    rpsSerie: null,
    rpsNumber: null,
    number: null,
    validationCode: null,
    value: 300,
    deductions: 0,
    effectiveDate: '2018-07-03',
    observations: 'Mensal referente aos trabalhos de Junho.',
    estimatedTaxesDescription: '',
    externalReference: null,
    taxes: {
      retainIss: false,
      iss: 3,
      cofins: 3,
      csll: 1,
      inss: 0,
      ir: 1.5,
      pis: 0.65,
    },
    municipalServiceCode: '1.01',
    municipalServiceName: 'Análise e desenvolvimento de sistemas',
  },
};
