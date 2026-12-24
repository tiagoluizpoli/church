import type {
  AsaasNoticesInput,
  FindAsaasCustomersInput,
} from './asaas-customer.types';
import { ASAAS_LARGEST_PAGE } from './asaas-values';

/** What the payment customer and the invoice customer share. */

/**
 * The customers not removed that carry exactly this reference
 * (https://docs.asaas.com/reference/listar-clientes). Each is compared, never
 * trusting Asaas's filter alone: callers update or delete what this finds.
 */
export async function findAsaasCustomers({
  client,
  externalReference,
}: FindAsaasCustomersInput): Promise<string[]> {
  const found: string[] = [];
  for (let offset = 0; ; offset += ASAAS_LARGEST_PAGE) {
    const page = await client.listCustomers({
      externalReference,
      offset,
      limit: ASAAS_LARGEST_PAGE,
    });
    for (const customer of page.data) {
      const isAsked = customer.externalReference === externalReference;
      if (isAsked && customer.deleted !== true) found.push(customer.id);
    }
    if (!page.hasMore) return found;
  }
}

/**
 * Switches off every notice still on
 * (https://docs.asaas.com/reference/atualizar-notificacao-existente) and
 * reads them back. Answers those still on: the caller must stop if any is.
 */
export async function switchOffAsaasNotices({
  client,
  customer,
}: AsaasNoticesInput): Promise<string[]> {
  for (const id of await enabledNoticeIds({ client, customer })) {
    await client.updateNotification({ id, body: { enabled: false } });
  }
  return await enabledNoticeIds({ client, customer });
}

/** The notices of a customer still on, every page read. */
async function enabledNoticeIds({
  client,
  customer,
}: AsaasNoticesInput): Promise<string[]> {
  const enabled: string[] = [];
  for (let offset = 0; ; offset += ASAAS_LARGEST_PAGE) {
    const page = await client.listCustomerNotifications({
      customer,
      offset,
      limit: ASAAS_LARGEST_PAGE,
    });
    for (const notice of page.data) {
      if (notice.enabled && notice.deleted !== true) enabled.push(notice.id);
    }
    if (!page.hasMore) return enabled;
  }
}
