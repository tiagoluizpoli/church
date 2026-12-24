import * as Sentry from '@sentry/bun';
import { scrubEvent } from '../privacy/privacy';
import type { InitErrorReportingInput } from './sentry-error-reporter.types';
import type {
  ErrorReport,
  ErrorReporter,
} from '@/shared/domain/contracts/infrastructure/error-reporter';

/**
 * Errors only: no tracing, no default integrations (reports are captured
 * explicitly), and every event goes through the privacy scrubber. Off unless
 * a DSN is set and the switch is on. Returns the DSN reports go to, or
 * undefined while reporting is off: the one place that rule lives.
 */
export function initErrorReporting({
  dsn,
  enabled,
  environment,
  revision,
  transport,
}: InitErrorReportingInput): string | undefined {
  if (!(dsn && enabled)) return undefined;
  Sentry.init({
    dsn,
    environment,
    release: revision,
    transport,
    enableOpenTelemetrySetup: false,
    defaultIntegrations: false,
    initialScope: { tags: { environment, revision } },
    // The scrubbed event is a field subset of the SDK's own event.
    beforeSend: (event) =>
      scrubEvent({ event, isFromServer: true }) as Sentry.ErrorEvent | null,
  });
  return dsn;
}

/** Sends the reports still queued, for a process about to exit; at most `timeoutMs`. */
export async function flushErrorReports(timeoutMs = 2000): Promise<void> {
  await Sentry.flush(timeoutMs);
}

export class SentryErrorReporter implements ErrorReporter {
  report({
    error,
    traceId,
    userId,
    churchId,
    request,
    tags,
    contexts,
    fingerprint,
  }: ErrorReport): void {
    Sentry.withScope((scope) => {
      if (traceId) {
        // The event's trace context names the same trace as the tag.
        scope.setPropagationContext({ traceId, sampleRand: Math.random() });
        scope.setTag('trace_id', traceId);
      }
      if (churchId) scope.setTag('church_id', churchId);
      if (userId) scope.setUser({ id: userId });
      if (tags) scope.setTags(tags);
      for (const [name, context] of Object.entries(contexts ?? {})) {
        scope.setContext(name, context);
      }
      if (fingerprint) scope.setFingerprint(fingerprint);
      // Raw request facts; beforeSend's scrubber trims them before sending.
      const requestData = request as Sentry.RequestEventData | undefined;
      if (requestData) {
        scope.addEventProcessor((event) => ({
          ...event,
          request: requestData,
        }));
      }
      Sentry.captureException(error);
    });
  }
}
