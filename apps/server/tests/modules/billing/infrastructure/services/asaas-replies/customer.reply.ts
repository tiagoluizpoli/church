import type { DocReply } from './doc-reply';

/**
 * A customer made with what the adapter sends, the same on create, read and
 * update (200). Recorded from the sandbox on 2026-12-24; the id is invented. The simulated Asaas
 * overwrites `id`, `name`, `cpfCnpj`, `notificationDisabled`,
 * `externalReference` and `deleted` with what it stores.
 */
export const customerReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/criar-novo-cliente',
    'https://docs.asaas.com/reference/recuperar-um-unico-cliente',
    'https://docs.asaas.com/reference/atualizar-cliente-existente',
  ],
  status: 200,
  body: {
    object: 'customer',
    id: 'cus_000000000001',
    dateCreated: '2026-12-24',
    name: 'Igreja Gravada',
    email: null,
    company: null,
    phone: null,
    mobilePhone: null,
    address: null,
    addressNumber: null,
    complement: null,
    province: null,
    postalCode: null,
    cpfCnpj: '11222333000181',
    personType: 'JURIDICA',
    deleted: false,
    additionalEmails: null,
    externalReference: 'c0ffee00-0000-4000-8000-0000000000f1',
    notificationDisabled: true,
    observations: null,
    municipalInscription: null,
    stateInscription: null,
    canDelete: true,
    cannotBeDeletedReason: null,
    canEdit: true,
    cannotEditReason: null,
    city: null,
    cityName: null,
    state: null,
    country: 'Brasil',
  },
};
