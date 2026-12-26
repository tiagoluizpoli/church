import { randomUUID } from 'node:crypto';
import { now, today } from '@lunalabs/time';
import { afterEach, vi } from 'vitest';
import {
  ASAAS_SANDBOX_URL,
  AsaasClient,
} from '@/modules/billing/infrastructure/services/asaas-client';
import type { AsaasHttp } from '@/modules/billing/infrastructure/services/asaas-client.types';
import { AsaasPaymentProvider } from '@/modules/billing/infrastructure/services/asaas-payment-provider';
import { describePaymentProviderContract } from '@/tests/modules/billing/domain/contracts/infrastructure/payment-provider.contract';
import { webhookEventReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/webhook-event.reply';

/**
 * The contract suite against the real Asaas sandbox. Runs only with
 * BILLING_PROVIDER=asaas and the sandbox key, never in CI; every other run
 * answers from the recordings and needs neither key nor network.
 */
const apiKey = process.env.ASAAS_API_KEY ?? '';
const asked =
  process.env.BILLING_PROVIDER === 'asaas' && apiKey !== '' && !process.env.CI;

const ID_HEAD_LENGTH = 8;
/** First groups of the contract's fixed ids. */
const FIXED_ID_HEADS = ['c0ffee00', 'b111c0de'];
const SANDBOX_TIMEOUT_MS = 90_000;

/**
 * A paid charge can't be removed from the sandbox, so each case gets ids of
 * its own: the contract's fixed ones are swapped on the way out and back.
 */
let ownIdHeads = new Map<string, string>();
const customersMade = new Set<string>();

const toSandbox = (text: string) =>
  [...ownIdHeads].reduce(
    (out, [fixed, own]) => out.replaceAll(fixed, own),
    text,
  );
const fromSandbox = (text: string) =>
  [...ownIdHeads].reduce(
    (out, [fixed, own]) => out.replaceAll(own, fixed),
    text,
  );

const http: AsaasHttp = async (request) => {
  const body = await request.text();
  const response = await fetch(toSandbox(request.url), {
    method: request.method,
    headers: request.headers,
    body: body ? toSandbox(body) : undefined,
    signal: request.signal,
  });
  const text = fromSandbox(await response.text());
  if (request.method === 'POST' && request.url.endsWith('/customers')) {
    const { id } = JSON.parse(text) as { id?: string };
    if (id) customersMade.add(id);
  }
  return new Response(text, { status: response.status });
};

const client = asked ? new AsaasClient({ apiKey, http }) : null;

interface SandboxCallInput {
  method: string;
  path: string;
}

/** A call the client has no method for: the sandbox's own test endpoints. */
async function sandbox({ method, path }: SandboxCallInput) {
  const response = await fetch(`${ASAAS_SANDBOX_URL}${path}`, {
    method,
    headers: new Headers([
      ['access_token', apiKey],
      ['user-agent', 'church-billing'],
    ]),
    signal: AbortSignal.timeout(SANDBOX_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Sandbox answered ${response.status} to ${method} ${path}`);
  }
  return (await response.json()) as Record<string, unknown>;
}

const notInSandbox = async (): Promise<never> => {
  throw new Error('The sandbox cannot do this: the case is skipped');
};

if (asked) {
  vi.setConfig({
    testTimeout: SANDBOX_TIMEOUT_MS,
    hookTimeout: SANDBOX_TIMEOUT_MS,
  });
  // Removing a customer also removes its unpaid charges.
  afterEach(async () => {
    for (const id of customersMade) await client?.deleteCustomer({ id });
    customersMade.clear();
  });
}

describePaymentProviderContract({
  name: 'asaas, on its sandbox',
  run: asked,
  cannot: ['refund', 'webhook', 'pix-automatic'],
  subject: {
    setUp: async () => {
      ownIdHeads = new Map(
        FIXED_ID_HEADS.map((fixed) => [
          fixed,
          randomUUID().slice(0, ID_HEAD_LENGTH),
        ]),
      );
      if (!client) throw new Error('The sandbox needs ASAAS_API_KEY');
      return new AsaasPaymentProvider({ client, webhookToken: randomUUID() });
    },
    // Asaas has a switch per notice and one per channel; a notice is off only with all off.
    enabledNotices: async ({ customer }) => {
      const { data } = await sandbox({
        method: 'GET',
        path: `/customers/${customer}/notifications?limit=100&offset=0`,
      });
      return (data as Record<string, unknown>[])
        .filter(
          (notice) =>
            notice.enabled ||
            Object.entries(notice).some(
              ([field, on]) => /EnabledFor/.test(field) && on === true,
            ),
        )
        .map(({ event }) => String(event));
    },
    pay: async ({ chargeId }) => {
      await sandbox({
        method: 'POST',
        path: `/sandbox/payment/${chargeId}/confirm`,
      });
    },
    forgedWebhook: () => ({
      headers: { 'asaas-access-token': 'a-token-asaas-never-had' },
      body: { ...webhookEventReply.body, payment: { id: 'pay_000000000001' } },
    }),
    today: () => today({ instant: now(), timeZone: 'America/Sao_Paulo' }),
    refund: notInSandbox,
    latestWebhook: notInSandbox,
    scheduleInstruction: notInSandbox,
    refuseAttempt: notInSandbox,
    revokeAuthorization: notInSandbox,
    latestAuthorizationWebhook: notInSandbox,
  },
});
