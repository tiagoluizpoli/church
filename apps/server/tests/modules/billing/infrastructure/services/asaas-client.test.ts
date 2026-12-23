import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ASAAS_SANDBOX_URL,
  AsaasClient,
} from '@/modules/billing/infrastructure/services/asaas-client';
import { AsaasRequestError } from '@/modules/billing/infrastructure/services/asaas-request-error';
import {
  AsaasDocsServer,
  DOCS_API_KEY,
} from '@/tests/modules/billing/infrastructure/services/asaas-docs-server';
import { badRequestReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/errors.reply';

const SERVER_SOURCE = fileURLToPath(
  new URL('../../../../../src/', import.meta.url),
);

/** The Asaas hosts the code may name: its docs, the sandbox API and the sandbox's pages. */
const ALLOWED_ASAAS_HOSTS = new Set([
  'docs.asaas.com',
  'api-sandbox.asaas.com',
  'sandbox.asaas.com',
]);

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts'))
    .map((name) => join(directory, name));
}

describe('AsaasClient', () => {
  it('knows only the sandbox', () => {
    expect(ASAAS_SANDBOX_URL).toBe('https://api-sandbox.asaas.com/v3');
  });

  it('names no Asaas host but the docs and the sandbox anywhere in the server code', () => {
    const named = sourceFiles(SERVER_SOURCE).flatMap((file) =>
      [
        ...readFileSync(file, 'utf8').matchAll(/[a-z0-9.-]*\basaas\.com\b/gi),
      ].map(([host]) => ({ file, host: host.toLowerCase() })),
    );
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter(({ host }) => !ALLOWED_ASAAS_HOSTS.has(host))).toEqual(
      [],
    );
  });

  it('sends the access_token header and a User-Agent to the sandbox', async () => {
    const server = new AsaasDocsServer();
    const client = new AsaasClient({ apiKey: DOCS_API_KEY, http: server.http });

    await client.getCustomer({ id: 'cus_000000000001' });

    const [request] = server.requests;
    expect(request?.headers.access_token).toBe(DOCS_API_KEY);
    expect(request?.headers['user-agent']).toBe('church-billing');
  });

  it('answers null when Asaas does not know the record', async () => {
    const server = new AsaasDocsServer();
    const client = new AsaasClient({ apiKey: DOCS_API_KEY, http: server.http });

    expect(await client.getPayment({ id: 'pay_000000000001' })).toBeNull();
    expect(await client.getCustomer({ id: 'cus_000000000001' })).toBeNull();
  });

  it("throws Asaas's error codes, never its descriptions", async () => {
    const server = new AsaasDocsServer();
    const client = new AsaasClient({ apiKey: DOCS_API_KEY, http: server.http });

    const refused = client.createPayment({
      body: {
        customer: 'cus_000000000001',
        billingType: 'UNDEFINED',
        value: 5,
        dueDate: '2027-03-20',
        externalReference: 'b111c0de-0000-4000-8000-0000000000c1',
        daysAfterDueDateToRegistrationCancellation: 365,
      },
    });

    await expect(refused).rejects.toBeInstanceOf(AsaasRequestError);
    await expect(refused).rejects.toMatchObject({
      status: 400,
      codes: ['invalid_customer'],
      message: 'Asaas answered 400 to POST /payments (invalid_customer).',
    });
    expect(JSON.stringify(badRequestReply.body)).toContain('Customer Inválido');
  });

  it('throws on a wrong key', async () => {
    const server = new AsaasDocsServer();
    const client = new AsaasClient({
      apiKey: 'not-the-key',
      http: server.http,
    });

    await expect(
      client.getCustomer({ id: 'cus_000000000001' }),
    ).rejects.toMatchObject({
      status: 401,
      codes: ['invalid_access_token'],
    });
  });

  describe('a removal Asaas does not confirm', () => {
    /** Asaas answering 200 with `body` to every request. */
    const answering = (body: unknown) =>
      new AsaasClient({
        apiKey: DOCS_API_KEY,
        http: async () => Response.json(body),
      });

    it.each([
      ['deleted: false', { deleted: false, id: 'pay_000000000001' }],
      ['another id', { deleted: true, id: 'pay_000000000002' }],
    ])('fails a charge removal answered with %s', async (_, body) => {
      await expect(
        answering(body).deletePayment({ id: 'pay_000000000001' }),
      ).rejects.toThrow(
        'Asaas did not confirm DELETE /payments/pay_000000000001.',
      );
    });

    it.each([
      ['deleted: false', { deleted: false, id: 'cus_000000000001' }],
      ['another id', { deleted: true, id: 'cus_000000000002' }],
    ])('fails a customer removal answered with %s', async (_, body) => {
      await expect(
        answering(body).deleteCustomer({ id: 'cus_000000000001' }),
      ).rejects.toThrow(
        'Asaas did not confirm DELETE /customers/cus_000000000001.',
      );
    });

    it('fails an authorization cancel answered for another authorization', async () => {
      const client = answering({
        id: 'auth_000000000002',
        status: 'CANCELLED',
        contractId: 'c4444444178944448444444444444444',
        customerId: 'cus_000000000001',
      });

      await expect(
        client.cancelPixAutomaticAuthorization({ id: 'auth_000000000001' }),
      ).rejects.toThrow(
        'Asaas did not confirm DELETE /pix/automatic/authorizations/auth_000000000001.',
      );
    });

    it('accepts a removal confirmed for the id it named', async () => {
      await expect(
        answering({ deleted: true, id: 'pay_000000000001' }).deletePayment({
          id: 'pay_000000000001',
        }),
      ).resolves.toBeUndefined();
    });
  });

  it('refuses to start without a key', () => {
    expect(() => new AsaasClient({ apiKey: '' })).toThrow('ASAAS_API_KEY');
  });
});
