import { appConfig } from '@church/app-config';
import { paymentHint } from '@church/db';
import { resetClock } from '@lunalabs/time';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import type { PaymentHintRepository } from '@/modules/billing/domain/contracts/infrastructure/payment-hint.repository';
import { DrizzlePaymentHintRepository } from '@/modules/billing/infrastructure/repositories/drizzle-payment-hint.repository';
import { AsaasClient } from '@/modules/billing/infrastructure/services/asaas-client';
import { AsaasPaymentProvider } from '@/modules/billing/infrastructure/services/asaas-payment-provider';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  AsaasDocsServer,
  DOCS_API_KEY,
  DOCS_WEBHOOK_TOKEN,
} from '@/tests/modules/billing/infrastructure/services/asaas-docs-server';
import {
  WEBHOOK_EVENT_ID,
  webhookEventReply,
} from '@/tests/modules/billing/infrastructure/services/asaas-replies/webhook-event.reply';
import { hintsStored } from '@/tests/test-support/payments';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

const PATH = appConfig.billing.paymentWebhook.path;
const CHARGE = 'pay_000000000001';
const EVENT = { ...webhookEventReply.body, payment: { id: CHARGE } };

/** The webhook route as the provider calls it: no session, the token in a header. */
const post = (
  server: UserHeaderApp,
  token: string | null,
  body: object = EVENT,
) =>
  server.app.inject({
    method: 'POST',
    url: PATH,
    headers: token === null ? {} : { 'asaas-access-token': token },
    payload: body,
  });

/** The Asaas adapter on its documentation's replies: no network, no key. */
function docsAsaas() {
  const docs = new AsaasDocsServer();
  return new AsaasPaymentProvider({
    client: new AsaasClient({ apiKey: DOCS_API_KEY, http: docs.http }),
    webhookToken: DOCS_WEBHOOK_TOKEN,
  });
}

afterEach(() => {
  resetClock();
});

describe('POST /webhooks/payments/asaas', () => {
  let server: UserHeaderApp;

  beforeAll(async () => {
    server = await startUserHeaderApp({ paymentProvider: docsAsaas() });
  });

  afterAll(async () => {
    await server.app.close();
  });

  beforeEach(async () => {
    await truncateAll();
  });

  it.each([
    ['a wrong token', 'not-the-webhook-token'],
    ['no token', null],
  ])('refuses %s with 401, storing nothing', async (_case, token) => {
    const response = await post(server, token);

    expect(response.statusCode).toBe(401);
    expect(await hintsStored()).toEqual([]);
  });

  it('refuses an event it can’t read with 400, storing nothing', async () => {
    const response = await post(server, DOCS_WEBHOOK_TOKEN, { id: 'evt_1' });

    expect(response.statusCode).toBe(400);
    expect(await hintsStored()).toEqual([]);
  });

  it('stores the hint, never the payload, and answers 200 once it is stored', async () => {
    const response = await post(server, DOCS_WEBHOOK_TOKEN);

    expect(response.statusCode).toBe(200);
    expect(await hintsStored()).toEqual([
      {
        eventId: WEBHOOK_EVENT_ID,
        type: 'PAYMENT_RECEIVED',
        chargeReference: CHARGE,
        // A charge we don't have names no Church.
        churchId: null,
        processed: null,
      },
    ]);
    const columns = Object.keys((await db.select().from(paymentHint))[0] ?? {});
    expect(columns).not.toContain('payload');
  });

  it('answers a redelivered event 200 and stores it once', async () => {
    expect((await post(server, DOCS_WEBHOOK_TOKEN)).statusCode).toBe(200);
    expect((await post(server, DOCS_WEBHOOK_TOKEN)).statusCode).toBe(200);

    expect(await hintsStored()).toHaveLength(1);
  });
});

describe('POST /webhooks/payments/asaas, the store failing', () => {
  let server: UserHeaderApp;

  beforeAll(async () => {
    const stored = new DrizzlePaymentHintRepository({ db });
    const failing: PaymentHintRepository = {
      store: async () => {
        throw new Error('The database is down.');
      },
      findChurchOfCharge: (input) => stored.findChurchOfCharge(input),
      findChurchOfAuthorization: (input) =>
        stored.findChurchOfAuthorization(input),
      listUnprocessed: (input) => stored.listUnprocessed(input),
      markProcessed: (input) => stored.markProcessed(input),
    };
    server = await startUserHeaderApp({
      paymentProvider: docsAsaas(),
      paymentHintRepository: failing,
    });
  });

  afterAll(async () => {
    await server.app.close();
  });

  beforeEach(async () => {
    await truncateAll();
  });

  it('answers an error, so the provider sends the event again', async () => {
    const response = await post(server, DOCS_WEBHOOK_TOKEN);

    expect(response.statusCode).toBe(500);
    expect(await hintsStored()).toEqual([]);
  });
});

describe('POST /webhooks/payments/asaas with BILLING_PROVIDER=off', () => {
  it('has no route', async () => {
    const server = await startUserHeaderApp({ paymentProvider: null });
    try {
      expect((await post(server, DOCS_WEBHOOK_TOKEN)).statusCode).toBe(404);
    } finally {
      await server.app.close();
    }
  });
});
