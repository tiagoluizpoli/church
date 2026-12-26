import { describe, expect, it } from 'vitest';
import { AsaasClient } from '@/modules/billing/infrastructure/services/asaas-client';
import { AsaasPaymentProvider } from '@/modules/billing/infrastructure/services/asaas-payment-provider';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import {
  AsaasDocsServer,
  DOCS_API_KEY,
  DOCS_WEBHOOK_TOKEN,
} from '@/tests/modules/billing/infrastructure/services/asaas-docs-server';
import { customerReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/customer.reply';

const CHURCH = ChurchId.from('c0ffee00-0000-4000-8000-000000001959');
const OTHER_CHURCH = ChurchId.from('c0ffee00-0000-4000-8000-000000001960');

const providerOver = (http: AsaasDocsServer['http']) =>
  new AsaasPaymentProvider({
    client: new AsaasClient({ apiKey: DOCS_API_KEY, http }),
    webhookToken: DOCS_WEBHOOK_TOKEN,
  });

/** Asaas answering every list with this one customer. */
const listing = (customer: unknown) =>
  providerOver(async () => Response.json({ hasMore: false, data: [customer] }));

/** The payment clean-up deletes every customer this search finds. */
describe("the search for a Church's customers at Asaas", () => {
  it("answers only that Church's, if Asaas ignores the reference filter", async () => {
    const server = new AsaasDocsServer();
    const provider = providerOver(server.http);
    const customerOf = async (churchId: ChurchId) => {
      const { customer } = await provider.ensureCustomer({
        churchId,
        customer: null,
        payer: { name: 'Igreja Inventada', document: '11222333000181' },
      });
      return customer;
    };
    const other = await customerOf(OTHER_CHURCH);
    const own = await customerOf(CHURCH);
    server.ignoreTheCustomerReferenceFilter();

    expect(await provider.findChurchCustomers({ churchId: CHURCH })).toEqual([
      own,
    ]);
    expect(
      await provider.findChurchCustomers({ churchId: OTHER_CHURCH }),
    ).toEqual([other]);
  });

  it('leaves out a customer with no reference', async () => {
    const provider = listing({
      ...customerReply.body,
      externalReference: null,
    });
    expect(await provider.findChurchCustomers({ churchId: CHURCH })).toEqual(
      [],
    );
  });

  it('fails on a reply without the reference, never reading it as no match', async () => {
    const { externalReference: _, ...withoutReference } =
      customerReply.body as Record<string, unknown>;
    await expect(
      listing(withoutReference).findChurchCustomers({ churchId: CHURCH }),
    ).rejects.toThrow(
      'Asaas answered GET /customers in a shape the client does not read.',
    );
  });
});
