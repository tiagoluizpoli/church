import type { DocReply } from './doc-reply';

/**
 * The customer example, the same on the create, read and update pages (200).
 * The simulated Asaas overwrites `id`, `name`, `cpfCnpj`,
 * `notificationDisabled`, `externalReference` and `deleted` with what it stores, and blanks the
 * contact and address fields: our requests never send them.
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
    id: 'cus_000005401844',
    dateCreated: '2024-07-12',
    name: 'John Doe',
    email: 'john.doe@asaas.com.br',
    phone: '90999999999',
    mobilePhone: '90999999999',
    address: 'Av. Paulista',
    addressNumber: '150',
    complement: 'Sala 201',
    province: 'Centro',
    city: 12565,
    cityName: 'São Paulo',
    state: 'SP',
    country: 'Brasil',
    postalCode: '01310000',
    cpfCnpj: '24971563792',
    personType: 'FISICA',
    deleted: false,
    additionalEmails: 'john.doe@asaas.com,john.doe.silva@asaas.com.br',
    externalReference: '12987382',
    notificationDisabled: false,
    observations: 'ótimo pagador, nenhum problema até o momento',
    foreignCustomer: false,
  },
};

/** The fields a reply never carries for our customers, blanked. */
export const BLANK_CONTACT = {
  email: null,
  phone: null,
  mobilePhone: null,
  address: null,
  addressNumber: null,
  complement: null,
  province: null,
  city: null,
  cityName: null,
  state: null,
  postalCode: null,
  additionalEmails: null,
  externalReference: null,
  observations: null,
};
