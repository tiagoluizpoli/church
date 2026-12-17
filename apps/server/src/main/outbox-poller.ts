import { type IOutboxPoller, OutboxPoller } from '@lunalabs/notifications';
import type { CreateOutboxPollerInput } from './outbox-poller.types';
import { OtelTracing } from '@/shared/infrastructure/services/otel-tracing';

/** The outbox poller as the server runs it, logging on the app's logger. */
export function createOutboxPoller({
  app,
  drainer,
  intervalMs,
  batchSize,
}: CreateOutboxPollerInput): IOutboxPoller {
  return new OutboxPoller({
    drainer,
    intervalMs,
    batchSize,
    logError: (message) => app.log.error(message),
    tracing: new OtelTracing(),
  });
}
