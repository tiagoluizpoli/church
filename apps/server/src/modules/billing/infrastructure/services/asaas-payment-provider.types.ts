import type {
  AsaasApi,
  AsaasPayment,
  AsaasPixAutomaticAuthorization,
  AsaasPixAutomaticInstruction,
  AsaasRefund,
} from './asaas-client.types';
import type {
  ProviderAuthorizationId,
  ProviderChargeState,
  ProviderChargeStatus,
  ProviderCustomerReference,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

export interface AsaasPaymentProviderInput {
  client: AsaasApi;
  /** `ASAAS_WEBHOOK_TOKEN`: what every webhook's `asaas-access-token` must be. */
  webhookToken: string;
}

export interface AsaasPaymentInput {
  payment: AsaasPayment;
}

export interface AsaasRefundsInput {
  refunds: AsaasRefund[];
}

export interface AsaasCustomerReferenceInput {
  customer: ProviderCustomerReference;
}

export interface AsaasReferenceInput {
  reference: string;
}

export interface AsaasStatusesInput {
  statuses: ProviderChargeStatus[];
}

/** Where a page of changed charges goes on: the Asaas status walked and the offset in it. */
export interface AsaasCursor {
  statusIndex: number;
  offset: number;
}

export interface AsaasCursorInput {
  cursor: string;
  /** How many Asaas statuses the walk has. */
  walkLength: number;
}

export interface AsaasDateInput {
  /** `yyyy-MM-dd`, or `yyyy-MM-dd HH:mm:ss`. */
  value: string;
}

export interface AsaasTokenInput {
  token: string;
}

export interface AsaasLiveInput {
  state: ProviderChargeState;
}

export interface AsaasMessageInput {
  message: string;
}

export interface AsaasChurchInput {
  churchId: ChurchId;
}

export interface AsaasContractInput {
  customer: ProviderCustomerReference;
  contractId: string;
}

export interface AsaasAuthorizationInput {
  authorizationId: ProviderAuthorizationId;
  customer: ProviderCustomerReference;
}

export interface AsaasAuthorizationReplyInput {
  authorization: AsaasPixAutomaticAuthorization;
}

export interface AsaasInstructionInput {
  instruction: AsaasPixAutomaticInstruction;
}

export interface AsaasFirstPaymentInput {
  customer: ProviderCustomerReference;
  /** The Bill's id. */
  reference: string;
  amountCents: number;
}
