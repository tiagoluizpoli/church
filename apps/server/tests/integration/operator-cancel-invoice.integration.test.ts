import { church, outboxMessage } from '@church/db';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DrizzleServiceInvoiceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-service-invoice.repository';
import { AsaasClient } from '@/modules/billing/infrastructure/services/asaas-client';
import { AsaasInvoiceProvider } from '@/modules/billing/infrastructure/services/asaas-invoice-provider';
import { DrizzleOperatorActionRepository } from '@/modules/core/infrastructure/repositories/drizzle-operator-action.repository';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  AsaasDocsServer,
  DOCS_API_KEY,
} from '@/tests/modules/billing/infrastructure/services/asaas-docs-server';
import { invalidDataReply } from '@/tests/modules/billing/infrastructure/services/asaas-replies/errors.reply';
import { setUpOperator } from '@/tests/test-support/bill-waiver';
import {
  INVOICE_CHURCH,
  invoicesHarness,
} from '@/tests/test-support/invoice-jobs';
import { storeInvoiceSettings } from '@/tests/test-support/invoice-settings';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';
import {
  INVOICE_REASON,
  invoiceActions,
  invoiceOperator,
} from '@/tests/test-support/operator-invoices';

// Spec #1553, section 10. March 2027's Bill of R$ 99,00, its invoice valid
// since Fri 05/03. Every tax value is made up.
const {
  fake,
  steerable,
  at,
  issueAt,
  checkAt,
  paidBill,
  refund,
  insertRow,
  rows,
  states,
  atProvider,
  onlyAtProvider,
} = invoicesHarness();

const SLUG = 'igreja-inventada';
const MARCH = ['--church', SLUG, '--month', '2027-03'];
const REQUESTED_AT = new Date('2027-03-08T13:00:00Z');
const SENT = {
  sentAt: new Date('2027-03-05T15:10:00Z'),
  providerInvoiceId: 'made-up-1',
};
const NONE_BY_ITSELF =
  'No new invoice comes by itself: issue-invoice makes one.';
const ASKED_FOR =
  'Cancellation asked for. The job sends it within about 10 minutes; the city hall may deny it.';

const DENIED =
  'The city hall or Asaas denied its cancellation, so the invoice stays valid: take it to the accountant. Nothing changed.';

const cancel = (
  target: string[] = MARCH,
  { confirm = true, invoiceProvider = 'fake' as 'fake' | null } = {},
) =>
  invoiceOperator({
    argv: [
      'cancel-invoice',
      ...target,
      '--reason',
      INVOICE_REASON,
      ...(confirm ? ['--confirm'] : []),
    ],
    invoiceProvider,
  });

const refused = (error: string) => ({ exit: 1, printed: [], error });

/** The Bill's one invoice, sent by the job and authorised by the city hall. */
async function authorisedInvoice() {
  const billId = await paidBill();
  await issueAt('2027-03-05 12:10');
  const { id: invoiceId } = await onlyAtProvider();
  await fake.authorise({ invoiceId });
  await issueAt('2027-03-05 12:20');
  expect(await states()).toEqual(['authorised']);
  at('2027-03-08 10:00');
  return { billId, invoiceId };
}

beforeEach(async () => {
  await setUpOperator();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('cancel-invoice on an authorised invoice', () => {
  it('the city hall cancels: cancelled, with no new one until issue-invoice', async () => {
    const { billId, invoiceId } = await authorisedInvoice();
    const [row] = await rows();
    steerable.reset();

    expect(await cancel()).toEqual({
      exit: 0,
      error: null,
      printed: [
        `Church: Igreja Inventada (${SLUG}).`,
        `Bill ${billId}, 2027-03: R$ 99.00, paid.`,
        'Invoice: authorised.',
        ASKED_FOR,
        NONE_BY_ITSELF,
      ],
    });
    expect(steerable.calls).toEqual([]);
    expect(await rows()).toEqual([{ ...row, cancelRequestedAt: REQUESTED_AT }]);
    expect(await invoiceActions()).toEqual([
      {
        kind: 'invoice_cancel_requested',
        churchId: INVOICE_CHURCH,
        churchName: 'Igreja Inventada',
        reason: INVOICE_REASON,
        before: {
          billId,
          month: '2027-03',
          totalCentavos: 9900,
          invoiceId: row?.id,
          invoice: 'authorised',
        },
        after: { cancellation: 'requested' },
      },
    ]);

    await issueAt('2027-03-08 10:10');
    expect(await onlyAtProvider()).toMatchObject({ state: 'cancelling' });
    await fake.finishCancellation({ invoiceId });
    await issueAt('2027-03-08 10:20');
    await issueAt('2027-03-08 10:30');
    await checkAt('2027-03-09 08:00');
    expect(await states()).toEqual(['cancelled']);
    await onlyAtProvider();

    at('2027-03-09 10:00');
    await invoiceOperator({
      argv: [
        'issue-invoice',
        ...MARCH,
        '--reason',
        INVOICE_REASON,
        '--confirm',
      ],
    });
    await issueAt('2027-03-09 10:10');
    expect(await states()).toEqual(['cancelled', 'sent']);
    expect(await atProvider()).toHaveLength(2);
  });

  it('the city hall denies: still valid, and a second cancel-invoice is refused', async () => {
    const { invoiceId } = await authorisedInvoice();
    await cancel();
    await issueAt('2027-03-08 10:10');
    await fake.denyCancellation({ invoiceId });
    await issueAt('2027-03-08 10:20');
    const before = await rows();
    expect(before).toMatchObject([
      {
        state: 'authorised',
        cancelRequestedAt: REQUESTED_AT,
        cancelDeniedAt: new Date('2027-03-08T13:20:00Z'),
      },
    ]);

    expect(await cancel()).toEqual(refused(DENIED));
    expect(await rows()).toEqual(before);
    expect(await invoiceActions()).toHaveLength(1);
  });

  it('Asaas answers 400: denied, asked no more, and one cancelled in its panel is still learnt', async () => {
    const asaas = new AsaasDocsServer();
    const adapter = new AsaasInvoiceProvider({
      client: new AsaasClient({ apiKey: DOCS_API_KEY, http: asaas.http }),
    });
    steerable.steer('issue', (input) => adapter.issue(input));
    steerable.steer('read', (input) => adapter.read(input));
    steerable.steer('list', (input) => adapter.list(input));
    steerable.steer('cancel', (input) => adapter.cancel(input));
    await paidBill();
    await issueAt('2027-03-05 12:10');
    const invoiceId = (await rows())[0]?.providerInvoiceId ?? '';
    asaas.invoices.move(invoiceId, 'AUTHORIZED');
    await issueAt('2027-03-05 12:20');
    at('2027-03-08 10:00');
    await cancel();

    asaas.failNext({
      method: 'POST',
      path: /\/cancel$/,
      answer: invalidDataReply,
    });
    await issueAt('2027-03-08 10:10');
    await issueAt('2027-03-08 10:20');
    await checkAt('2027-03-10 03:00');
    expect(steerable.inputsOf('cancel')).toEqual([{ invoiceId }]);
    expect(await rows()).toMatchObject([
      {
        state: 'authorised',
        cancelRequestedAt: REQUESTED_AT,
        cancelDeniedAt: new Date('2027-03-08T13:10:00Z'),
      },
    ]);
    const { printed } = await invoiceOperator({ argv: ['billing-status'] });
    expect(printed.join('\n')).toContain('2027-03 invoice cancellation denied');
    expect(await cancel()).toEqual(refused(DENIED));

    asaas.invoices.move(invoiceId, 'CANCELED');
    await checkAt('2027-03-11 03:00');
    expect(await states()).toEqual(['cancelled']);
  });

  it('without --confirm: a preview, and nothing written', async () => {
    const { billId } = await authorisedInvoice();
    const before = await rows();
    expect(await cancel(MARCH, { confirm: false })).toEqual({
      exit: 0,
      error: null,
      printed: [
        `Church: Igreja Inventada (${SLUG}).`,
        `Bill ${billId}, 2027-03: R$ 99.00, paid.`,
        'Invoice: authorised.',
        'Its cancellation will be asked for.',
        NONE_BY_ITSELF,
        'Nothing changed. Run it again with --confirm to ask for it.',
      ],
    });
    expect(await rows()).toEqual(before);
    expect(await invoiceActions()).toEqual([]);
  });

  it('on a refunded Bill: allowed, and says nothing of a new invoice', async () => {
    const { billId } = await authorisedInvoice();
    await refund(billId, '2027-03-07 10:00');
    expect((await cancel(MARCH, { confirm: false })).printed.slice(1)).toEqual([
      `Bill ${billId}, 2027-03: R$ 99.00, unpaid.`,
      'Invoice: authorised.',
      'Its cancellation will be asked for.',
      'Nothing changed. Run it again with --confirm to ask for it.',
    ]);
    expect((await cancel()).printed.slice(3)).toEqual([ASKED_FOR]);
    expect(await rows()).toMatchObject([{ cancelRequestedAt: REQUESTED_AT }]);
  });

  it('asked for twice: the second is refused, with the day of the first', async () => {
    await authorisedInvoice();
    await cancel();
    at('2027-03-09 10:00');
    expect(await cancel()).toEqual(
      refused(
        'Its cancellation was already asked for on 2027-03-08. Nothing changed.',
      ),
    );
    expect(await rows()).toMatchObject([{ cancelRequestedAt: REQUESTED_AT }]);
    expect(await invoiceActions()).toHaveLength(1);
  });

  it('the request outlives the daily check, which finds the invoice still valid', async () => {
    const { invoiceId } = await authorisedInvoice();
    await cancel();
    // The provider can't be asked yet: only the check's list answers.
    steerable.steer('read', () => Promise.reject(new Error('Planted: down')));
    await checkAt('2027-03-09 08:00').catch(() => {});
    steerable.release('read');
    expect(await rows()).toMatchObject([
      { state: 'authorised', cancelRequestedAt: REQUESTED_AT },
    ]);
    await issueAt('2027-03-09 08:10');
    await fake.finishCancellation({ invoiceId });
    await checkAt('2027-03-10 08:00');
    expect(await rows()).toMatchObject([
      { state: 'cancelled', cancelRequestedAt: REQUESTED_AT },
    ]);
  });

  it("a deleted Church's, by --bill, with no message", async () => {
    const { billId } = await authorisedInvoice();
    await db.delete(church).where(eq(church.id, INVOICE_CHURCH));
    expect((await cancel(['--bill', billId])).printed[0]).toBe(
      'Church: deleted.',
    );
    expect(await rows()).toMatchObject([{ cancelRequestedAt: REQUESTED_AT }]);
    expect(await invoiceActions()).toMatchObject([
      { kind: 'invoice_cancel_requested', churchId: null, churchName: null },
    ]);
    expect(await db.select().from(outboxMessage)).toEqual([]);
  });
});

describe('cancel-invoice refuses', () => {
  it.each([
    'waiting',
    'sent',
    'refused',
    'cancelled',
  ] as const)('an invoice that is %s', async (state) => {
    const billId = await paidBill();
    await insertRow({
      billId,
      state,
      createdAt: '2027-03-05 12:10',
      over: {
        waiting: {},
        sent: SENT,
        refused: {},
        cancelled: {
          ...SENT,
          cancelRequestedAt: new Date('2027-03-06T15:00:00Z'),
        },
      }[state],
    });
    const before = await rows();
    expect(await cancel()).toEqual(
      refused(
        `The Bill's invoice is ${state}; only an authorised one can be cancelled. Nothing changed.`,
      ),
    );
    expect(await rows()).toEqual(before);
    expect(await invoiceActions()).toEqual([]);
  });

  it('a Bill with no invoice, and a month with no Bill', async () => {
    expect(await cancel()).toEqual(refused('No Bill for 2027-03.'));
    await paidBill();
    expect(await cancel()).toEqual(
      refused('The Bill has no invoice. Nothing changed.'),
    );
  });

  it("another provider's invoice", async () => {
    const billId = await paidBill();
    await insertRow({
      billId,
      state: 'authorised',
      createdAt: '2027-03-05 12:10',
      over: { ...SENT, provider: 'asaas' },
    });
    expect(await cancel()).toEqual(
      refused(
        'An earlier invoice of this Bill belongs to asaas; the configured provider is fake. Nothing changed.',
      ),
    );
    expect(await rows()).toMatchObject([{ cancelRequestedAt: null }]);
  });

  it('while a tax value is missing, with retainIss: true, and while billing is off', async () => {
    await authorisedInvoice();
    const { issRate: _missing, ...taxValues } = MADE_UP_TAX_VALUES;
    await storeInvoiceSettings({ opensOn: '2027-03-01', taxValues });
    expect(await cancel()).toEqual(
      refused(
        'The invoice tax values are incomplete: issRate is missing. Nothing changed.',
      ),
    );
    await storeInvoiceSettings({
      opensOn: '2027-03-01',
      taxValues: { ...MADE_UP_TAX_VALUES, retainIss: true },
    });
    expect((await cancel()).error).toContain('retainIss must be false');
    expect(await cancel(MARCH, { invoiceProvider: null })).toEqual(
      refused(
        'This environment has no invoice provider (BILLING_PROVIDER=off). Nothing changed.',
      ),
    );
    expect(await rows()).toMatchObject([{ cancelRequestedAt: null }]);
    expect(await invoiceActions()).toEqual([]);
  });

  it('--all-refused, which is not its flag, and no target', async () => {
    const all = await cancel(['--all-refused']);
    expect(all.error?.split('\n')[0]).toBe(
      '--all-refused is not a flag of this command.',
    );
    const none = await cancel([]);
    expect(none.error?.split('\n')[0]).toBe(
      'Name one: --church with --month, or --bill.',
    );
  });
});

describe('cancel-invoice writes both or neither', () => {
  it('no request when its Operator Action fails', async () => {
    await authorisedInvoice();
    vi.spyOn(
      DrizzleOperatorActionRepository.prototype,
      'record',
    ).mockRejectedValueOnce(new Error('Planted: no record'));
    expect(await cancel()).toEqual(refused('Planted: no record'));
    expect(await rows()).toMatchObject([{ cancelRequestedAt: null }]);
    expect(await invoiceActions()).toEqual([]);
  });

  it('no Operator Action when its request fails', async () => {
    await authorisedInvoice();
    vi.spyOn(
      DrizzleServiceInvoiceRepository.prototype,
      'requestCancellation',
    ).mockRejectedValueOnce(new Error('Planted: no request'));
    expect(await cancel()).toEqual(refused('Planted: no request'));
    expect(await rows()).toMatchObject([{ cancelRequestedAt: null }]);
    expect(await invoiceActions()).toEqual([]);
  });
});
