import { bill, church, outboxMessage } from '@church/db';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InvoiceProviderError } from '@/modules/billing/domain/errors/invoice-provider-error';
import { DrizzleServiceInvoiceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-service-invoice.repository';
import { DrizzleOperatorActionRepository } from '@/modules/core/infrastructure/repositories/drizzle-operator-action.repository';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { setUpOperator } from '@/tests/test-support/bill-waiver';
import { insertBill } from '@/tests/test-support/invoice-bills';
import {
  ANA,
  CNPJ,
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

// Spec #1553, section 10. March 2027's Bill of R$ 99,00, paid Fri 05/03. Every
// tax value is made up.
const {
  steerable,
  at,
  issueAt,
  paidBill,
  refund,
  waive,
  insertRow,
  saveProfile,
  rows,
  states,
  atProvider,
  onlyAtProvider,
} = invoicesHarness();

const SLUG = 'igreja-inventada';
const CHURCH_LINE = `Church: Igreja Inventada (${SLUG}).`;
const NOTHING_CHANGED =
  'Nothing changed. Run it again with --confirm to ask for it.';
const ASKED_FOR =
  'Invoice asked for. The job sends it within about 10 minutes.';
const MARCH = ['--church', SLUG, '--month', '2027-03'];
const REASON = ['--reason', INVOICE_REASON];

const issue = (
  target: string[] = MARCH,
  { confirm = true, invoiceProvider = 'fake' as 'fake' | null } = {},
) =>
  invoiceOperator({
    argv: [
      'issue-invoice',
      ...target,
      ...REASON,
      ...(confirm ? ['--confirm'] : []),
    ],
    invoiceProvider,
  });

const refused = (error: string) => ({ exit: 1, printed: [], error });

/** The provider refuses every invoice, as a wrong address or code makes it. */
const refuseAll = () =>
  steerable.steer('issue', () =>
    Promise.reject(
      new InvoiceProviderError({ refusal: 'invalid-request', message: 'no' }),
    ),
  );

async function refusedBill(input: Parameters<typeof paidBill>[0] = {}) {
  const billId = await paidBill(input);
  await insertRow({
    billId,
    state: 'refused',
    origin: 'job',
    createdAt: '2027-03-05 12:10',
  });
  return billId;
}

beforeEach(async () => {
  await setUpOperator();
  at('2027-03-08 10:00');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('issue-invoice on a paid Bill', () => {
  it('with no start date: that Bill gets its one invoice from the job, and no other Bill does', async () => {
    await storeInvoiceSettings({ taxValues: MADE_UP_TAX_VALUES });
    const billId = await paidBill();
    await paidBill({ month: '2027-02-01' });

    expect(await issue()).toEqual({
      exit: 0,
      error: null,
      printed: [
        CHURCH_LINE,
        `Bill ${billId}, 2027-03: R$ 99.00, paid.`,
        'Invoice: none.',
        ASKED_FOR,
      ],
    });
    expect(await rows()).toMatchObject([
      { billId, state: 'waiting', origin: 'operator', provider: 'fake' },
    ]);
    const [{ id: invoiceId } = { id: '' }] = await rows();
    expect(await invoiceActions()).toEqual([
      {
        kind: 'invoice_requested',
        churchId: INVOICE_CHURCH,
        churchName: 'Igreja Inventada',
        reason: INVOICE_REASON,
        before: {
          billId,
          month: '2027-03',
          totalCentavos: 9900,
          invoice: 'none',
        },
        after: { invoiceId, invoice: 'waiting' },
      },
    ]);

    await issueAt('2027-03-08 10:10');

    expect(await onlyAtProvider()).toMatchObject({
      reference: `church-nfse-${invoiceId}`,
      amountCents: 9900,
    });
    expect(await states()).toEqual(['sent']);
  });

  it('without --confirm: a preview, and nothing written', async () => {
    const billId = await refusedBill();
    const before = await rows();

    expect(await issue(MARCH, { confirm: false })).toEqual({
      exit: 0,
      error: null,
      printed: [
        CHURCH_LINE,
        `Bill ${billId}, 2027-03: R$ 99.00, paid.`,
        'Invoice: refused.',
        'A new invoice will be asked for.',
        NOTHING_CHANGED,
      ],
    });
    expect(await rows()).toEqual(before);
    expect(await invoiceActions()).toEqual([]);
  });

  it('run twice: the second is refused, with one row and one Operator Action', async () => {
    await paidBill();
    await issue();

    expect(await issue()).toEqual(
      refused('The Bill already has a live invoice: waiting. Nothing changed.'),
    );
    expect(await states()).toEqual(['waiting']);
    expect(await invoiceActions()).toHaveLength(1);
  });

  it.each([
    'sent',
    'authorised',
  ] as const)('is refused while its invoice is %s, also beside a newer refused one', async (state) => {
    const billId = await paidBill();
    const sentAt = new Date('2027-03-05T15:10:00Z');
    await insertRow({
      billId,
      state,
      createdAt: '2027-03-05 12:10',
      over: { sentAt, providerInvoiceId: 'made-up-1' },
    });
    await insertRow({
      billId,
      state: 'refused',
      createdAt: '2027-03-06 12:10',
    });

    expect(await issue()).toEqual(
      refused(
        `The Bill already has a live invoice: ${state}. Nothing changed.`,
      ),
    );
    expect(await rows()).toHaveLength(2);
  });

  it('replaces a cancelled one', async () => {
    const billId = await paidBill();
    await insertRow({
      billId,
      state: 'cancelled',
      createdAt: '2027-03-05 12:10',
      over: { cancelRequestedAt: new Date('2027-03-06T15:00:00Z') },
    });

    expect((await issue()).printed.slice(2)).toEqual([
      'Invoice: cancelled.',
      ASKED_FOR,
    ]);
    expect(await states()).toEqual(['cancelled', 'waiting']);
  });

  it('a wrong CEP refused, the profile corrected: after the job, the new address', async () => {
    const billId = await paidBill();
    refuseAll();
    await issueAt('2027-03-05 12:10');
    steerable.reset();
    await saveProfile(CNPJ, '13015904');
    at('2027-03-08 10:00');

    expect((await issue()).exit).toBe(0);
    await issueAt('2027-03-08 10:10');

    expect(steerable.inputsOf('issue')).toMatchObject([
      { customer: { payer: { address: { cep: '13015904' } } } },
    ]);
    await onlyAtProvider();
    expect(await states()).toEqual(['refused', 'sent']);
    const [stored] = await db.select().from(bill).where(eq(bill.id, billId));
    expect(stored?.payerCep).toBe('13010001');
  });
});

describe('issue-invoice refuses', () => {
  it('an unpaid Bill', async () => {
    await refund(await paidBill(), '2027-03-06 10:00');
    expect(await issue()).toEqual(
      refused('The Bill is unpaid. Nothing changed.'),
    );
    expect(await rows()).toEqual([]);
    expect(await invoiceActions()).toEqual([]);
  });

  it('a waived Bill', async () => {
    await waive(await paidBill());
    expect(await issue()).toEqual(
      refused('The Bill is waived. Nothing changed.'),
    );
    expect(await rows()).toEqual([]);
  });

  it("a Bill below the provider's minimum", async () => {
    await insertBill({
      churchId: INVOICE_CHURCH,
      month: '2027-03-01' as never,
      status: 'forgiven',
      forgivenReason: 'below_minimum',
      totalCentavos: 300,
      paidOn: null,
    });
    expect(await issue()).toEqual(
      refused('The Bill is below the minimum. Nothing changed.'),
    );
    expect(await rows()).toEqual([]);
  });

  it('a Bill of R$ 0', async () => {
    await insertBill({
      churchId: INVOICE_CHURCH,
      month: '2027-03-01' as never,
      status: 'nothing-to-pay',
      totalCentavos: 0,
      paidOn: null,
    });
    expect(await issue()).toEqual(
      refused('The Bill is R$ 0. Nothing changed.'),
    );
    expect(await rows()).toEqual([]);
  });

  it('a Bill that never got a payer', async () => {
    await insertBill({
      churchId: INVOICE_CHURCH,
      month: '2027-03-01' as never,
      status: 'paid',
      totalCentavos: 9900,
      paidOn: '2027-03-05' as never,
    });
    expect(await issue()).toEqual(
      refused(
        'The Bill has no payer, so no invoice can be sent. Nothing changed.',
      ),
    );
    expect(await rows()).toEqual([]);
  });

  it('a Bill with an earlier try at another provider', async () => {
    const billId = await paidBill();
    await insertRow({
      billId,
      state: 'refused',
      createdAt: '2027-03-05 12:10',
      over: { provider: 'asaas' },
    });
    expect(await issue()).toEqual(
      refused(
        'An earlier invoice of this Bill belongs to asaas; the configured provider is fake. Nothing changed.',
      ),
    );
    expect(await states()).toEqual(['refused']);
  });

  it('a month with no Bill, and a Bill id that is none', async () => {
    expect(await issue()).toEqual(refused('No Bill for 2027-03.'));
    expect(
      await issue(['--bill', 'c1958000-0000-4000-8000-000000000009']),
    ).toEqual(refused('No Bill c1958000-0000-4000-8000-000000000009.'));
  });

  it('while a tax value is missing, naming it', async () => {
    await paidBill();
    const { issRate: _missing, ...taxValues } = MADE_UP_TAX_VALUES;
    await storeInvoiceSettings({ opensOn: '2027-03-01', taxValues });
    expect(await issue()).toEqual(
      refused(
        'The invoice tax values are incomplete: issRate is missing. Nothing changed.',
      ),
    );
    expect(await rows()).toEqual([]);
    expect(await invoiceActions()).toEqual([]);
  });

  it('with retainIss: true, saying why', async () => {
    await paidBill();
    await storeInvoiceSettings({
      opensOn: '2027-03-01',
      taxValues: { ...MADE_UP_TAX_VALUES, retainIss: true },
    });
    expect(await issue()).toEqual(
      refused(
        'The invoice tax values are incomplete: retainIss must be false: an invoice saying ISS was withheld on a Bill paid in full would be wrong. Nothing changed.',
      ),
    );
    expect(await rows()).toEqual([]);
  });

  it('while billing is off', async () => {
    await paidBill();
    expect(await issue(MARCH, { invoiceProvider: null })).toEqual(
      refused(
        'This environment has no invoice provider (BILLING_PROVIDER=off). Nothing changed.',
      ),
    );
    expect(await rows()).toEqual([]);
  });

  it.each([
    [[], 'Name one: --church with --month, --bill, or --all-refused.'],
    [
      [...MARCH, '--all-refused'],
      'Name one: --church with --month, --bill, or --all-refused.',
    ],
    [
      ['--bill', 'c1958000-0000-4000-8000-000000000009', '--month', '2027-03'],
      'Name one: --church with --month, --bill, or --all-refused.',
    ],
    [['--church', SLUG], 'Missing required input: --month'],
    [
      ['--church', SLUG, '--month', '2027-13'],
      '--month must be yyyy-MM, not "2027-13".',
    ],
    [['--bill', 'march'], '--bill must be a Bill id, not "march".'],
  ])('the arguments %j', async (target, sentence) => {
    await paidBill();
    const { exit, error } = await issue(target);
    expect(exit).toBe(1);
    expect(error?.split('\n')[0]).toBe(sentence);
    expect(await rows()).toEqual([]);
  });

  it('a run without a reason', async () => {
    await paidBill();
    const { error } = await invoiceOperator({
      argv: ['issue-invoice', ...MARCH, '--confirm'],
    });
    expect(error?.split('\n')[0]).toBe('Missing required input: --reason');
    expect(await rows()).toEqual([]);
  });
});

describe('issue-invoice writes both or neither', () => {
  it('no row when its Operator Action fails', async () => {
    await paidBill();
    vi.spyOn(
      DrizzleOperatorActionRepository.prototype,
      'record',
    ).mockRejectedValueOnce(new Error('Planted: no record'));
    expect(await issue()).toEqual(refused('Planted: no record'));
    expect(await rows()).toEqual([]);
    expect(await invoiceActions()).toEqual([]);
  });

  it('no Operator Action when its row fails', async () => {
    await paidBill();
    vi.spyOn(
      DrizzleServiceInvoiceRepository.prototype,
      'addForOperator',
    ).mockRejectedValueOnce(new Error('Planted: no row'));
    expect(await issue()).toEqual(refused('Planted: no row'));
    expect(await rows()).toEqual([]);
    expect(await invoiceActions()).toEqual([]);
  });
});

describe("a deleted Church's refused invoice", () => {
  it('is replaced by --bill, with no message, and its Operator Action names no Church', async () => {
    const billId = await refusedBill({ payer: ANA });
    await db.delete(church).where(eq(church.id, INVOICE_CHURCH));

    const answer = await issue(['--bill', billId]);

    expect(answer).toEqual({
      exit: 0,
      error: null,
      printed: [
        'Church: deleted.',
        `Bill ${billId}, 2027-03: R$ 99.00, paid.`,
        'Invoice: refused.',
        ASKED_FOR,
      ],
    });
    expect(await invoiceActions()).toMatchObject([
      {
        kind: 'invoice_requested',
        churchId: null,
        churchName: null,
        before: { billId, invoice: 'refused' },
      },
    ]);
    await issueAt('2027-03-08 10:10');
    await onlyAtProvider();
    expect(await states()).toEqual(['refused', 'sent']);
    expect(await db.select().from(outboxMessage)).toEqual([]);
  });
});

describe('issue-invoice --all-refused', () => {
  const ALL = ['--all-refused'];

  it('a wrong service code refused 50, the value fixed: 50 rows, 50 Operator Actions, and 50 invoices after the job', async () => {
    const months = Array.from({ length: 50 }, (_, index) => {
      const year = 2020 + Math.floor(index / 12);
      const month = String((index % 12) + 1).padStart(2, '0');
      return `${year}-${month}-01`;
    });
    for (const month of months) await paidBill({ month });
    refuseAll();
    await issueAt('2027-03-05 12:10');
    steerable.reset();
    expect(await states()).toEqual(Array(50).fill('refused'));
    at('2027-03-08 10:00');

    const answer = await issue(ALL);

    expect(answer.exit).toBe(0);
    expect(answer.printed).toHaveLength(51);
    expect(answer.printed[0]).toBe(
      `2020-01, Igreja Inventada (${SLUG}), R$ 99.00, paid: asked for.`,
    );
    expect(answer.printed.at(-1)).toBe(
      '50 refused: 50 asked for, 0 skipped, 0 failed. The job sends them within about 10 minutes.',
    );
    expect(await rows()).toHaveLength(100);
    expect(await invoiceActions()).toHaveLength(50);

    await issueAt('2027-03-08 10:10');
    expect(await atProvider()).toHaveLength(50);
    expect(
      new Set((await atProvider()).map((made) => made.reference)).size,
    ).toBe(50);
  });

  it('takes only paid Bills whose invoice is refused, a deleted Church’s too; the preview writes nothing', async () => {
    const orphan = await refusedBill({ month: '2027-01-01' });
    await db.update(bill).set({ churchId: null }).where(eq(bill.id, orphan));
    const march = await refusedBill();
    await refund(
      await refusedBill({ month: '2027-02-01' }),
      '2027-03-06 10:00',
    );
    const replaced = await refusedBill({ month: '2026-12-01' });
    await insertRow({ billId: replaced, createdAt: '2027-03-06 12:00' });
    await paidBill({ month: '2026-11-01' });
    const before = await rows();

    expect(await issue(ALL, { confirm: false })).toEqual({
      exit: 0,
      error: null,
      printed: [
        `2027-01, Bill ${orphan} of a deleted Church, R$ 99.00, paid: will be asked for.`,
        `2027-03, Igreja Inventada (${SLUG}), R$ 99.00, paid: will be asked for.`,
        `2 refused: 2 will be asked for, 0 skipped. ${NOTHING_CHANGED}`,
      ],
    });
    expect(await rows()).toEqual(before);

    await issue(ALL);
    const added = (await rows()).filter(
      ({ state, createdAt }) =>
        state === 'waiting' && createdAt > new Date('2027-03-08T00:00:00Z'),
    );
    expect(new Set(added.map(({ billId }) => billId))).toEqual(
      new Set([orphan, march]),
    );
    expect(await invoiceActions()).toHaveLength(2);
  });

  it('a Bill refunded meanwhile is skipped with its reason, and one that fails holds no other back', async () => {
    const january = await refusedBill({ month: '2027-01-01' });
    const february = await refusedBill({ month: '2027-02-01' });
    const march = await refusedBill();
    const { listRefusedBills } = DrizzleServiceInvoiceRepository.prototype;
    vi.spyOn(
      DrizzleServiceInvoiceRepository.prototype,
      'listRefusedBills',
    ).mockImplementationOnce(async function (
      this: DrizzleServiceInvoiceRepository,
    ) {
      const listed = await listRefusedBills.call(this);
      await refund(january, '2027-03-08 09:59');
      return listed;
    });
    vi.spyOn(
      DrizzleOperatorActionRepository.prototype,
      'record',
    ).mockRejectedValueOnce(new Error('Planted: no record'));

    expect(await issue(ALL)).toEqual({
      exit: 1,
      error: 'Not every refused invoice was asked for. Run it again.',
      printed: [
        `2027-01, Igreja Inventada (${SLUG}), R$ 99.00, unpaid: skipped. The Bill is unpaid.`,
        `Bill ${february}: failed. Planted: no record`,
        `2027-03, Igreja Inventada (${SLUG}), R$ 99.00, paid: asked for.`,
        '3 refused: 1 asked for, 1 skipped, 1 failed. The job sends them within about 10 minutes.',
      ],
    });
    expect(await invoiceActions()).toMatchObject([
      { before: { billId: march } },
    ]);

    expect((await issue(ALL)).printed.at(-1)).toMatch(/^1 refused: 1 asked/);
  });

  it('with none refused', async () => {
    await paidBill();
    expect(await issue(ALL)).toEqual({
      exit: 0,
      error: null,
      printed: ['No refused invoice on a paid Bill. Nothing changed.'],
    });
  });

  it('refuses whole while a value is missing', async () => {
    await refusedBill();
    await storeInvoiceSettings({ opensOn: '2027-03-01' });
    expect(await issue(ALL)).toEqual(
      refused(
        'The invoice tax values are incomplete: billing_invoice_tax_values is missing. Nothing changed.',
      ),
    );
  });
});
