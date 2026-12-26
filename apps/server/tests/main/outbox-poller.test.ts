import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFastify } from '@/main/fastify/setup';
import { createOutboxPoller } from '@/main/outbox-poller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';

const INTERVAL_MS = 1000;
/** pino's error level, which the production Grafana rule matches. */
const PINO_ERROR_LEVEL = 50;

const drainer = { drainOnce: vi.fn() };
let app: FastifyTypedInstance;
let lines: string[];

beforeEach(async () => {
  lines = [];
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
    logStream: { write: (line: string) => lines.push(line) },
  });
  vi.useFakeTimers();
  drainer.drainOnce.mockReset();
});

afterEach(async () => {
  vi.useRealTimers();
  await app.close();
});

describe('the outbox poller wiring', () => {
  it('logs a failed tick at error level on the server logger', async () => {
    drainer.drainOnce.mockRejectedValueOnce(new Error('secret detail'));
    const poller = createOutboxPoller({
      app,
      drainer,
      intervalMs: INTERVAL_MS,
      batchSize: 10,
    });
    poller.start();
    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    await poller.stop();

    const entries = lines.map((line) => JSON.parse(line));
    expect(entries).toContainEqual(
      expect.objectContaining({
        level: PINO_ERROR_LEVEL,
        msg: '[OutboxPoller] drain tick failed: Error',
      }),
    );
  });
});
