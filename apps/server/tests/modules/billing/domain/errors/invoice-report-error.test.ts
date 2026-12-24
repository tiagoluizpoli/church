// biome-ignore-all lint/style/useNamingConvention: Sentry event fields are snake_case on the wire
import { parseInstant } from '@lunalabs/time';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { invoiceReport } from '@/modules/billing/domain/errors/invoice-report-error';
import { parseErrorEnvelope } from '@/modules/core/infrastructure/services/error-report-tunnel';
import {
  type CapturedReports,
  captureErrorReports,
  testErrorReporter,
} from '@/tests/test-support/error-report-capture';

const AT = parseInstant({ value: '2027-03-05T12:00:00.000Z' });
const BILL = 'b1955000-0000-4000-8000-000000000001';
const OTHER_BILL = 'b1955000-0000-4000-8000-000000000002';
const REFERENCE = `church-nfse-${BILL}`;
const DSN = 'https://public@tracker.test/1';

const billNumbered = (index: number) =>
  `b1955000-0000-4000-8000-${String(index).padStart(12, '0')}`;

let captured: CapturedReports;

beforeAll(() => {
  captured = captureErrorReports();
});

afterEach(() => {
  captured.clear();
});

async function sent(report: Parameters<typeof testErrorReporter.report>[0]) {
  testErrorReporter.report(report);
  const [event] = await captured.settle();
  return event as {
    contexts?: Record<string, unknown>;
    fingerprint?: string[];
    exception: { values: { type: string }[] };
  };
}

describe('an invoice report, as the error tracker gets it', () => {
  it('names the kind, the total and each Bill, and is an issue of its own', async () => {
    const event = await sent(
      invoiceReport({ kind: 'refused', billIds: [BILL, OTHER_BILL], at: AT }),
    );

    expect(event.exception.values[0]?.type).toBe('InvoiceReportError');
    expect(event.contexts?.billing_invoices).toEqual({
      kind: 'refused',
      total: 2,
      bills: [BILL, OTHER_BILL],
    });
    expect(event.fingerprint).toEqual([
      'billing-invoices',
      'refused',
      '2027-03-05T12:00:00.000Z',
    ]);
  });

  it('names an unknown invoice by our reference', async () => {
    const event = await sent(
      invoiceReport({ kind: 'unknown', references: [REFERENCE], at: AT }),
    );

    expect(event.contexts?.billing_invoices).toEqual({
      kind: 'unknown',
      total: 1,
      references: [REFERENCE],
    });
  });

  it('names at most 100 Bills, with the total of all', async () => {
    const billIds = Array.from({ length: 101 }, (_, index) =>
      billNumbered(index),
    );
    const event = await sent(invoiceReport({ kind: 'late', billIds, at: AT }));

    expect(event.contexts?.billing_invoices).toEqual({
      kind: 'late',
      total: 101,
      bills: billIds.slice(0, 100),
    });
  });

  it('drops a value in any other form', async () => {
    const event = await sent({
      error: new Error('Ana'),
      contexts: {
        billing_invoices: {
          kind: 'refused',
          total: 3,
          bills: [BILL, 'Ana Souza'],
          references: [REFERENCE, 'church-nfse-Ana'],
          payer: 'Ana Souza',
        },
        payer: { name: 'Ana Souza' },
      },
      fingerprint: ['billing-invoices', 'refused', 'Ana Souza'],
    });

    expect(event.contexts?.billing_invoices).toEqual({
      kind: 'refused',
      total: 3,
      bills: [BILL],
      references: [REFERENCE],
    });
    expect(event.fingerprint).toBeUndefined();
    expect(captured.envelopes.join('')).not.toContain('Ana');
  });

  it('drops the context of an unlisted kind, and still sends the report', async () => {
    const event = await sent({
      error: new Error('x'),
      contexts: { billing_invoices: { kind: 'Ana', total: 1, bills: [BILL] } },
      fingerprint: ['billing-invoices', 'Ana', AT],
    });

    expect(event.exception.values).toHaveLength(1);
    expect(event.contexts?.billing_invoices).toBeUndefined();
    expect(event.fingerprint).toBeUndefined();
  });
});

describe('a browser report through the tunnel', () => {
  it('keeps neither the context nor the fingerprint', () => {
    const { contexts, fingerprint } = invoiceReport({
      kind: 'refused',
      billIds: [BILL],
      at: AT,
    });
    const outcome = parseErrorEnvelope({
      dsn: DSN,
      body: [
        JSON.stringify({ dsn: DSN }),
        JSON.stringify({ type: 'event' }),
        JSON.stringify({
          exception: { values: [{ type: 'Error' }] },
          contexts,
          fingerprint,
        }),
      ].join('\n'),
    });

    if (!outcome.accepted) throw new Error(`Refused: ${outcome.refusal}`);
    const event = JSON.parse(outcome.envelope.split('\n')[2] ?? '{}');
    expect(event).toEqual({
      exception: { values: [{ type: 'Error' }] },
      contexts: {},
    });
  });
});
