import type { RegisterPaymentWebhookInput } from './payment-webhook.types';
import { isRateLimited } from '@/shared/api/utils/rate-limit';

const OK = 200;
const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR = 500;
/** An Asaas event is a few kilobytes: its charge, never a file. */
const BODY_LIMIT_BYTES = 64 * 1024;

/**
 * The payment provider's webhook (spec #1551 section 7), outside `/api/v1`
 * and OpenAPI like the error-report tunnel: no session, its own body and
 * rate limits, authenticated by the provider's token in constant time. It
 * stores the event's hint and answers 200 only after that commit, so a
 * failed store answers an error and the provider sends the event again; a
 * redelivered event answers 200 and stores nothing. The payload is never
 * stored or logged: `billing.process-payment-events` reads the charge again.
 */
export function registerPaymentWebhook({
  app,
  webhook,
}: RegisterPaymentWebhookInput): void {
  if (!webhook) return;
  const { recorder, settings } = webhook;
  const { path, windowMs, maxRequests } = settings;
  app.post(
    path,
    { bodyLimit: BODY_LIMIT_BYTES, schema: { hide: true } },
    async (request, reply) => {
      const limit = { windowMs, maxRequests };
      if (
        isRateLimited({ bucket: 'payment-webhook', key: request.ip, limit })
      ) {
        return reply.code(TOO_MANY_REQUESTS).send();
      }
      try {
        const { headers, body } = request;
        const recorded = await recorder.record({ headers, body });
        if (recorded.outcome === 'refused') {
          request.log.warn(
            { refusal: recorded.reason },
            'Payment webhook refused',
          );
          const unauthentic = recorded.reason === 'unauthentic';
          return reply.code(unauthentic ? UNAUTHORIZED : BAD_REQUEST).send();
        }
        return reply.code(OK).send();
      } catch (error) {
        // The provider retries a failed delivery; the error is logged scrubbed.
        request.log.error({ err: error }, 'Payment webhook not stored');
        return reply.code(SERVER_ERROR).send();
      }
    },
  );
}
