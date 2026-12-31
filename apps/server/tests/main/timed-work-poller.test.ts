import type { RunDueInput } from '@lunalabs/timed-work';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFastify } from '@/main/fastify/setup';
import { createTimedWorkPoller } from '@/main/timed-work-poller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';

const INTERVAL_MS = 1000;
/** pino's error level, which the production Grafana rule matches. */
const PINO_ERROR_LEVEL = 50;

const runner = { runDue: vi.fn<(input: RunDueInput) => Promise<void>>() };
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
  runner.runDue.mockReset();
});

afterEach(async () => {
  vi.useRealTimers();
  await app.close();
});

async function oneTick(): Promise<Record<string, unknown>[]> {
  const poller = createTimedWorkPoller({
    app,
    timedWork: { runner, pollIntervalMs: INTERVAL_MS },
  });
  poller.start();
  await vi.advanceTimersByTimeAsync(INTERVAL_MS);
  await poller.stop();
  return lines.map((line) => JSON.parse(line));
}

describe('the timed work poller wiring', () => {
  it('logs a failed tick at error level on the server logger, by name only', async () => {
    runner.runDue.mockRejectedValueOnce(
      new Error('failed for ana.souza@example.com'),
    );

    const entries = await oneTick();

    expect(entries).toContainEqual(
      expect.objectContaining({
        level: PINO_ERROR_LEVEL,
        msg: '[TimedWork] tick failed: Error',
      }),
    );
    expect(lines.join('\n')).not.toContain('ana.souza@example.com');
  });

  it("logs a job's failure line at error level on the server logger", async () => {
    const line = '[TimedWork] job test.failing failed 5 times in a row: Error';
    runner.runDue.mockImplementationOnce(async ({ logError }) => {
      logError(line);
    });

    const entries = await oneTick();

    expect(entries).toContainEqual(
      expect.objectContaining({ level: PINO_ERROR_LEVEL, msg: line }),
    );
  });
});
