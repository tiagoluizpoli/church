import type { AsaasApi } from './asaas-client.types';

export interface FindAsaasCustomersInput {
  client: AsaasApi;
  externalReference: string;
}

export interface AsaasNoticesInput {
  client: AsaasApi;
  /** Asaas's id for the customer. */
  customer: string;
}
