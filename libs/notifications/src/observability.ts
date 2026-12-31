export interface InSpanInput<T> {
  name: string;
  run: () => Promise<T>;
}

/** The app's tracer: runs work inside a new active span. */
export interface Tracing {
  inSpan<T>(input: InSpanInput<T>): Promise<T>;
}

/** The tracer as the drainer sees it: spans and the active trace id. */
export interface TraceReader extends Tracing {
  /** The active span's trace id, or undefined outside a recorded trace. */
  activeTraceId(): string | undefined;
}

export interface ErrorReport {
  error: unknown;
  traceId?: string;
  /** Extra id tags, e.g. the outbox message id. */
  tags?: Record<string, string>;
}

/** Sends an unexpected error to the app's error tracker. */
export interface ErrorReporter {
  report(report: ErrorReport): void;
}

/** Runs work in one transaction; `TTx` is the app's opaque transaction value. */
export interface UnitOfWork<TTx> {
  run<T>(work: (tx: TTx) => Promise<T>): Promise<T>;
}
