import { bill, serviceInvoice } from '@church/db';
import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { InvoiceProviderError } from '@/modules/billing/domain/errors/invoice-provider-error';
import { DrizzleServiceInvoiceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-service-invoice.repository';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { saoPaulo } from '@/tests/test-support/bills';
import { insertBill } from '@/tests/test-support/invoice-bills';
import {
  ANA,
  CNPJ,
  INVOICE_CHURCH,
  invoicesHarness,
} from '@/tests/test-support/invoice-jobs';
import { storeInvoiceSettings } from '@/tests/test-support/invoice-settings';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';
import { QUALIFYING_BILL_CASES } from '@/tests/test-support/qualifying-bill-cases';

// March 2027's Bill is R$ 99,00 = 9900 centavos, worked by hand.
const {
  fake,
  steerable,
  reporter,
  logged,
  at,
  issueAt,
  checkAt,
  paidBill,
  refund,
  payAgain,
  insertRow,
  requestCancel,
  saveProfile,
  rows,
  states,
  atProvider,
  onlyAtProvider,
  reports,
} = invoicesHarness();

const date = (wallClock: string) => new Date(saoPaulo(wallClock));
const connectionLost = () => Promise.reject(new TypeError('fetch failed'));

/** One Bill, invoiced and authorised on Fri 05/03 by 12:20. */
async function authorisedBill() {
  const billId = await paidBill();
  await issueAt('2027-03-05 12:10');
  const invoice = await onlyAtProvider();
  await fake.authorise({ invoiceId: invoice.id });
  await issueAt('2027-03-05 12:20');
  const [row] = await rows();
  if (!row) throw new Error('No row');
  return { billId, invoiceId: invoice.id, rowId: row.id };
}

describe('what billing.issue-invoices sends', () => {
  it('issues one invoice of a Bill paid Fri 05/03, and follows it to authorised', async () => {
    const billId = await paidBill();

    await issueAt('2027-03-05 12:10');

    const [row] = await rows();
    expect(steerable.inputsOf('issue')).toEqual([
      {
        reference: `church-nfse-${row?.id}`,
        customer: {
          reference: `church-nfse-payer-${billId}`,
          customerId: null,
          payer: {
            legalName: 'Igreja Inventada',
            documentType: 'cnpj',
            document: '11222333000181',
            address: {
              street: 'Rua Inventada',
              number: '10',
              complement: 'Casa 2',
              bairro: 'Centro',
              city: 'Campinas',
              uf: 'SP',
              cep: '13010001',
            },
          },
        },
        amountCentavos: 9900,
        issueOn: '2027-03-05',
        description:
          'Licença de uso do software — março/2027: Escala de voluntários',
        observations: 'Fatura de março/2027',
        taxValues: MADE_UP_TAX_VALUES,
      },
    ]);
    expect(row).toMatchObject({ billId, state: 'sent', origin: 'job' });

    const invoice = await onlyAtProvider();
    await fake.authorise({ invoiceId: invoice.id });
    await issueAt('2027-03-05 12:20');
    await issueAt('2027-03-05 12:30');

    expect(await rows()).toMatchObject([
      { state: 'authorised', providerInvoiceId: invoice.id },
    ]);
    expect(await onlyAtProvider()).toMatchObject({ amountCents: 9900 });
    expect(reporter.reports).toEqual([]);
  });

  it('dates it by São Paulo: 23:50 there is the next day in UTC', async () => {
    await paidBill();
    await issueAt('2027-03-05 23:50');
    expect(steerable.inputsOf('issue')).toMatchObject([
      { issueOn: '2027-03-05' },
    ]);
  });

  it('sends the total of a full and a pro-rated line, the Module named once', async () => {
    // R$ 99,00 and 10 of 30 days of R$ 99,00: 9900 + 3300.
    await paidBill({
      totalCentavos: 13_200,
      lines: [
        { kind: 'full', amountCentavos: 9900 },
        { kind: 'pro-rated', amountCentavos: 3300 },
      ],
    });
    await issueAt('2027-03-05 12:10');
    expect(steerable.inputsOf('issue')).toMatchObject([
      {
        amountCentavos: 13_200,
        description:
          'Licença de uso do software — março/2027: Escala de voluntários',
      },
    ]);
  });

  it("sends November's to Ana and December's to the CNPJ, November paid last", async () => {
    await saveProfile(CNPJ, '13010001');
    await paidBill({
      month: '2026-12-01',
      paidOn: '2027-03-02',
      payer: CNPJ,
    });
    await paidBill({ month: '2026-11-01', paidOn: '2027-03-05', payer: ANA });
    await issueAt('2027-03-05 12:10');
    expect(
      steerable
        .inputsOf('issue')
        .map(({ customer, observations }) => [
          observations,
          customer.payer.legalName,
          customer.payer.document,
        ])
        // Both rows are added at one moment, so either may go first.
        .sort(),
    ).toEqual([
      ['Fatura de dezembro/2026', 'Igreja Inventada', '11222333000181'],
      ['Fatura de novembro/2026', 'Ana Souza Inventada', '12345678909'],
    ]);
  });

  it('still sends it for a Church deleted after paying', async () => {
    const billId = await paidBill();
    await db.update(bill).set({ churchId: null }).where(eq(bill.id, billId));
    await issueAt('2027-03-05 12:10');
    expect(await onlyAtProvider()).toMatchObject({ amountCents: 9900 });
  });

  it('changes nothing on the Bill', async () => {
    const billId = await paidBill();
    const read = () => db.select().from(bill).where(eq(bill.id, billId));
    const before = await read();
    await issueAt('2027-03-05 12:10');
    await issueAt('2027-03-05 12:20');
    expect(await read()).toEqual(before);
  });
});

describe('which Bills billing.issue-invoices picks', () => {
  it('leaves one paid Sun 28/02, until the date moves back to 01/02', async () => {
    await paidBill({ paidOn: '2027-02-28', learntAt: '2027-03-01 08:00' });
    await issueAt('2027-03-01 09:00');
    expect(await atProvider()).toEqual([]);

    await storeInvoiceSettings({
      opensOn: '2027-02-01',
      taxValues: MADE_UP_TAX_VALUES,
    });
    await issueAt('2027-03-01 09:10');
    await issueAt('2027-03-01 09:20');
    expect(await onlyAtProvider()).toMatchObject({ amountCents: 9900 });
  });

  it.each(
    QUALIFYING_BILL_CASES.filter(({ qualifies }) => !qualifies),
  )('sends none for one $name', async (given) => {
    await insertBill({
      ...given,
      churchId: INVOICE_CHURCH,
      month: '2027-03-01' as never,
    });
    await issueAt('2027-07-01 12:00');
    expect(await rows()).toEqual([]);
    expect(steerable.calls).toEqual([]);
  });

  it('calls no provider with neither setting and no operator row', async () => {
    await storeInvoiceSettings({});
    await paidBill();
    await issueAt('2027-03-05 12:10');
    expect(steerable.calls).toEqual([]);
    expect(await rows()).toEqual([]);
    expect(logged).toEqual([]);
  });

  it("sends only the operator's row with no start date", async () => {
    await storeInvoiceSettings({ taxValues: MADE_UP_TAX_VALUES });
    const asked = await paidBill();
    await paidBill({ month: '2027-02-01' });
    await insertRow({ billId: asked, createdAt: '2027-03-05 12:05' });
    await issueAt('2027-03-05 12:10');
    expect(await rows()).toMatchObject([
      { billId: asked, state: 'sent', origin: 'operator' },
    ]);
    await onlyAtProvider();
  });
});

describe('a setting that is missing or wrong', () => {
  const NO_ISS_RATE = { ...MADE_UP_TAX_VALUES, issRate: undefined };

  it('sends nothing with a tax value missing, follows what was sent, and fails naming it', async () => {
    const sent = await paidBill();
    await issueAt('2027-03-05 12:10');
    const invoice = await onlyAtProvider();
    await fake.authorise({ invoiceId: invoice.id });
    await paidBill({ month: '2027-02-01' });
    await storeInvoiceSettings({
      opensOn: '2027-03-01',
      taxValues: NO_ISS_RATE,
    });

    await expect(issueAt('2027-03-05 12:20')).rejects.toMatchObject({
      name: 'InvoiceSettingError',
      message: expect.stringContaining('issRate'),
    });

    expect(await rows()).toMatchObject([{ billId: sent, state: 'authorised' }]);
    await onlyAtProvider();
    expect(logged).toEqual([
      expect.stringMatching(
        /^\[billing\.issue-invoices\] invoices wait for .*issRate/,
      ),
    ]);
  });

  it("keeps a job's untried row while a tax value is missing, then sends it", async () => {
    const billId = await paidBill();
    await insertRow({ billId, origin: 'job', createdAt: '2027-03-05 12:05' });
    await storeInvoiceSettings({
      opensOn: '2027-03-01',
      taxValues: NO_ISS_RATE,
    });
    await expect(issueAt('2027-03-05 12:10')).rejects.toThrow('issRate');
    expect(await states()).toEqual(['waiting']);
    expect(steerable.calls).toEqual([]);

    await storeInvoiceSettings({
      opensOn: '2027-03-01',
      taxValues: MADE_UP_TAX_VALUES,
    });
    await issueAt('2027-03-05 12:20');
    expect(await states()).toEqual(['sent']);
  });

  it("fails naming the value for an operator's row that waits, with no date", async () => {
    await storeInvoiceSettings({ taxValues: NO_ISS_RATE });
    const billId = await paidBill();
    await insertRow({ billId, createdAt: '2027-03-05 12:05' });
    await expect(issueAt('2027-03-05 12:10')).rejects.toThrow('issRate');
    expect(await states()).toEqual(['waiting']);
    expect(steerable.calls).toEqual([]);
  });

  it('still follows one sent to authorised once the date is removed', async () => {
    await paidBill();
    await issueAt('2027-03-05 12:10');
    const invoice = await onlyAtProvider();
    await storeInvoiceSettings({ taxValues: MADE_UP_TAX_VALUES });
    await fake.authorise({ invoiceId: invoice.id });
    await issueAt('2027-03-05 12:20');
    expect(await states()).toEqual(['authorised']);
  });

  it.each([
    ['removed', undefined],
    ['moved later', '2027-04-01'],
  ])('with the date %s, removes an untried row and only searches a tried one', async (_name, opensOn) => {
    const untried = await paidBill();
    const tried = await paidBill({ month: '2027-02-01' });
    await insertRow({
      billId: untried,
      origin: 'job',
      createdAt: '2027-03-05 12:05',
    });
    const triedRow = await insertRow({
      billId: tried,
      origin: 'job',
      createdAt: '2027-03-05 12:05',
      over: { triedAt: date('2027-03-05 12:05') },
    });
    await storeInvoiceSettings({ opensOn, taxValues: MADE_UP_TAX_VALUES });

    // Right after the try, and again once its wait is over: neither fails.
    await issueAt('2027-03-05 12:10');
    await issueAt('2027-03-05 12:20');

    expect(await rows()).toMatchObject([{ id: triedRow, state: 'waiting' }]);
    expect(steerable.inputsOf('issue')).toEqual([]);

    // Its invoice is listed at last: adopted, with no date still.
    await fake.issue({
      ...issueInputFor(triedRow),
      issueOn: '2027-03-05' as never,
    });
    await issueAt('2027-03-05 12:30');
    expect(await rows()).toMatchObject([{ id: triedRow, state: 'sent' }]);
    await onlyAtProvider();
  });
});

/** What an earlier try sent for a row, as far as the fake keeps it. */
function issueInputFor(rowId: string) {
  return {
    reference: `church-nfse-${rowId}`,
    customer: {
      reference: 'church-nfse-payer-x',
      customerId: null,
      payer: {} as never,
    },
    amountCentavos: 9900,
    description: '',
    observations: '',
    taxValues: MADE_UP_TAX_VALUES,
  };
}

describe('a refusal and a failure', () => {
  it('names 50 refused Bills in one report, and sends none again', async () => {
    const billIds: string[] = [];
    for (let index = 0; index < 50; index += 1) {
      const year = 2000 + Math.floor(index / 12);
      const month = String((index % 12) + 1).padStart(2, '0');
      billIds.push(await paidBill({ month: `${year}-${month}-01` }));
    }
    await issueAt('2027-03-05 12:10');
    for (const { id } of await atProvider()) {
      await fake.refuse({ invoiceId: id });
    }

    await issueAt('2027-03-05 12:20');
    await issueAt('2027-03-05 12:30');

    const [report, ...others] = reports();
    expect(others).toEqual([]);
    expect(report?.kind).toBe('refused');
    expect(report?.named).toHaveLength(50);
    expect(new Set(report?.named)).toEqual(new Set(billIds));
    expect(steerable.inputsOf('issue')).toHaveLength(50);
    expect(new Set(await states())).toEqual(new Set(['refused']));
  });

  it('marks refused one the provider refuses at once, and never sends it again', async () => {
    const billId = await paidBill();
    steerable.steer('issue', () =>
      Promise.reject(
        new InvoiceProviderError({
          refusal: 'invalid-request',
          message: 'refused',
        }),
      ),
    );
    await issueAt('2027-03-05 12:10');
    steerable.release('issue');
    await issueAt('2027-03-05 12:20');
    expect(await states()).toEqual(['refused']);
    expect(reports()).toEqual([{ kind: 'refused', named: [billId] }]);
    expect(await atProvider()).toEqual([]);
  });

  it('still reports a refusal when a later step fails', async () => {
    const billId = await paidBill();
    steerable.steer('issue', () =>
      Promise.reject(
        new InvoiceProviderError({
          refusal: 'invalid-request',
          message: 'refused',
        }),
      ),
    );
    vi.spyOn(
      DrizzleServiceInvoiceRepository.prototype,
      'listOpen',
    ).mockRejectedValueOnce(new Error('connection lost'));
    await expect(issueAt('2027-03-05 12:10')).rejects.toThrow(
      'connection lost',
    );
    expect(await states()).toEqual(['refused']);
    expect(reports()).toEqual([{ kind: 'refused', named: [billId] }]);
  });

  it('refuses nothing while the provider is unreachable, then sends it once', async () => {
    await paidBill();
    steerable.steer('list', connectionLost);
    steerable.steer('issue', connectionLost);
    await expect(issueAt('2027-03-05 12:10')).rejects.toThrow('fetch failed');
    await expect(issueAt('2027-03-05 12:20')).rejects.toThrow('fetch failed');
    expect(await states()).toEqual(['waiting']);
    expect(reports()).toEqual([]);

    steerable.reset();
    await issueAt('2027-03-05 12:30');
    expect(await states()).toEqual(['sent']);
    await onlyAtProvider();
  });

  it('sends the one that works beside one that always fails, and still follows', async () => {
    const followed = await authorisedBill();
    await requestCancel(followed.rowId, '2027-03-05 12:25');
    const bad = await paidBill({ month: '2027-01-01', paidOn: '2027-03-01' });
    const good = await paidBill({ month: '2027-02-01', paidOn: '2027-03-02' });
    steerable.steer('issue', (input) =>
      input.observations === 'Fatura de janeiro/2027'
        ? connectionLost()
        : fake.issue(input),
    );

    for (const time of ['12:30', '12:40', '12:50']) {
      await expect(issueAt(`2027-03-05 ${time}`)).rejects.toThrow(
        'fetch failed',
      );
    }

    const stored = await rows();
    expect(stored.find(({ billId }) => billId === bad)?.state).toBe('waiting');
    expect(stored.find(({ billId }) => billId === good)?.state).toBe('sent');
    const provided = await fake.read({ invoiceId: followed.invoiceId });
    expect(provided?.state).toBe('cancelling');
    expect(logged[0]).toMatch(
      new RegExp(
        `^\\[billing\\.issue-invoices\\] invoice failed bill=${bad} invoice=[0-9a-f-]{36} error=TypeError$`,
      ),
    );
  });

  it('tries the never tried first, then the one tried longest ago', async () => {
    const recent = await paidBill({ month: '2027-01-01' });
    const oldest = await paidBill({ month: '2027-02-01' });
    const never = await paidBill();
    for (const [billId, triedAt] of [
      [recent, '2027-03-05 11:30'],
      [oldest, '2027-03-05 11:00'],
    ] as const) {
      await insertRow({
        billId,
        origin: 'job',
        createdAt: '2027-03-05 10:00',
        over: { triedAt: date(triedAt) },
      });
    }
    await issueAt('2027-03-05 12:10');
    expect(
      steerable.inputsOf('issue').map(({ customer }) => customer.reference),
    ).toEqual(
      [never, oldest, recent].map((billId) => `church-nfse-payer-${billId}`),
    );
  });

  it('stops sending at the run limit and goes on in the next run', async () => {
    await paidBill({ month: '2027-01-01', paidOn: '2027-03-01' });
    await paidBill({ month: '2027-02-01', paidOn: '2027-03-02' });
    steerable.steer('issue', async (input) => {
      const invoice = await fake.issue(input);
      at('2027-03-05 12:12');
      return invoice;
    });
    await issueAt('2027-03-05 12:10');
    expect(await atProvider()).toHaveLength(1);
    await issueAt('2027-03-05 12:20');
    expect(await atProvider()).toHaveLength(2);
  });

  it('writes no payer, refusal text or link to a log or a report', async () => {
    await paidBill({ payer: ANA });
    await paidBill({ month: '2027-02-01', payer: ANA });
    const said = 'CPF 12345678909 de Ana Souza Inventada';
    let calls = 0;
    steerable.steer('issue', () => {
      calls += 1;
      return Promise.reject(
        calls === 1
          ? new InvoiceProviderError({
              refusal: 'invalid-request',
              message: said,
            })
          : new Error(said),
      );
    });
    await expect(issueAt('2027-03-05 12:10')).rejects.toThrow();
    const written = [
      ...logged,
      ...reporter.reports.map(
        ({ error, ...rest }) => `${error} ${JSON.stringify(rest)}`,
      ),
      JSON.stringify(await rows()),
    ].join('\n');
    expect(logged).toHaveLength(1);
    expect(reporter.reports).toHaveLength(1);
    expect(written).not.toMatch(/Ana|12345678909|Rua|13010001|\.pdf|ana@/);
  });
});

describe('a try whose answer was lost', () => {
  it('fails the run while it waits, and creates nothing', async () => {
    const billId = await paidBill();
    await insertRow({
      billId,
      origin: 'job',
      createdAt: '2027-03-05 12:05',
      over: { triedAt: date('2027-03-05 12:05') },
    });
    await expect(issueAt('2027-03-05 12:14')).rejects.toMatchObject({
      name: 'InvoiceAnswerPendingError',
    });
    expect(steerable.inputsOf('issue')).toEqual([]);
    await issueAt('2027-03-05 12:15');
    await onlyAtProvider();
  });

  it("doesn't fail for a row whose Bill has another provider's invoice", async () => {
    const billId = await paidBill();
    await insertRow({
      billId,
      state: 'refused',
      createdAt: '2027-03-05 12:01',
      over: { provider: 'asaas' },
    });
    await insertRow({ billId, createdAt: '2027-03-05 12:05' });
    await issueAt('2027-03-05 12:10');
    await issueAt('2027-03-05 12:20');
    expect(await states()).toEqual(['refused', 'waiting']);
    expect(steerable.calls).toEqual([]);
  });

  it('adopts the oldest live of two found, reports them, and creates none', async () => {
    const billId = await paidBill();
    const rowId = await insertRow({
      billId,
      origin: 'job',
      createdAt: '2027-03-05 11:00',
      over: { triedAt: date('2027-03-05 11:00') },
    });
    const input = { ...issueInputFor(rowId), issueOn: '2027-03-05' as never };
    at('2027-03-05 11:01');
    const first = await fake.issue(input);
    at('2027-03-05 11:02');
    await fake.issue(input);
    await issueAt('2027-03-05 12:10');
    expect(await rows()).toMatchObject([
      { state: 'sent', providerInvoiceId: first.invoiceId },
    ]);
    expect(reports()).toEqual([{ kind: 'two-live', named: [billId] }]);
    expect(await atProvider()).toHaveLength(2);
  });
});

describe('a Bill no longer paid', () => {
  it('drops a tried row once the search shows nothing was created', async () => {
    const billId = await paidBill();
    steerable.steer('issue', connectionLost);
    await expect(issueAt('2027-03-05 12:10')).rejects.toThrow();
    steerable.release('issue');
    await refund(billId, '2027-03-05 12:15');
    await issueAt('2027-03-05 12:20');
    expect(await rows()).toEqual([]);
    expect(await atProvider()).toEqual([]);

    await payAgain(billId, '2027-03-08 09:00');
    await issueAt('2027-03-08 09:10');
    await onlyAtProvider();
  });

  it('reports a valid invoice on an unpaid Bill once, in either order', async () => {
    const early = await authorisedBill();
    await refund(early.billId, '2027-03-05 13:00');
    await issueAt('2027-03-05 13:10');
    await issueAt('2027-03-05 13:20');
    expect(reports()).toEqual([
      { kind: 'valid-on-unpaid-bill', named: [early.billId] },
    ]);

    // The other order: refunded while being issued, authorised after.
    const late = await paidBill({ month: '2027-02-01' });
    await issueAt('2027-03-05 13:30');
    await refund(late, '2027-03-05 13:35');
    await issueAt('2027-03-05 13:40');
    expect(reports()).toHaveLength(1);
    const [, second] = await atProvider();
    await fake.authorise({ invoiceId: second?.id ?? '' });
    await issueAt('2027-03-05 13:50');
    await issueAt('2027-03-05 14:00');
    expect(reports().slice(1)).toEqual([
      { kind: 'valid-on-unpaid-bill', named: [late] },
    ]);
  });

  it('reports it again when a second payment is refunded too', async () => {
    const { billId } = await authorisedBill();
    await refund(billId, '2027-03-05 13:00');
    await issueAt('2027-03-05 13:10');
    await payAgain(billId, '2027-03-08 09:00');
    await issueAt('2027-03-08 09:10');
    await refund(billId, '2027-03-09 09:00');
    await issueAt('2027-03-09 09:10');
    await issueAt('2027-03-09 09:20');
    expect(reports()).toHaveLength(2);
    await onlyAtProvider();
  });
});

describe('when an invoice is replaced', () => {
  const WRONG_CEP = '13010001';
  const RIGHT_CEP = '13010999';

  /** Refused by the city, then the operator's row as `issue-invoice` adds it. */
  async function refusedThenAsked() {
    const billId = await paidBill();
    await issueAt('2027-03-05 12:10');
    const refused = await onlyAtProvider();
    await fake.refuse({ invoiceId: refused.id });
    await issueAt('2027-03-05 12:20');
    await insertRow({ billId, createdAt: '2027-03-05 14:00' });
    return { billId, refusedId: refused.id };
  }

  it('sends the corrected address for the same CNPJ, the snapshot unchanged', async () => {
    const { billId } = await refusedThenAsked();
    await saveProfile(CNPJ, RIGHT_CEP);
    await issueAt('2027-03-05 14:10');
    const [first, second] = steerable.inputsOf('issue');
    expect(first?.customer.payer.address.cep).toBe(WRONG_CEP);
    expect(second?.customer).toMatchObject({
      customerId: `church-nfse-payer-${billId}`,
      payer: { document: '11222333000181', address: { cep: RIGHT_CEP } },
    });
    expect(await states()).toEqual(['refused', 'sent']);
    const [stored] = await db.select().from(bill).where(eq(bill.id, billId));
    expect(stored?.payerCep).toBe(WRONG_CEP);
  });

  it('sends the snapshot again when the profile has a new CNPJ', async () => {
    await refusedThenAsked();
    await saveProfile(
      { ...CNPJ, payerDocument: '99888777000166' } as never,
      RIGHT_CEP,
    );
    await issueAt('2027-03-05 14:10');
    expect(steerable.inputsOf('issue')[1]?.customer.payer).toMatchObject({
      document: '11222333000181',
      address: { cep: WRONG_CEP },
    });
  });

  it("adopts one refused in our row but valid at the provider, and drops the operator's", async () => {
    const billId = await paidBill();
    await issueAt('2027-03-05 12:10');
    const invoice = await onlyAtProvider();
    await fake.authorise({ invoiceId: invoice.id });
    const [first] = await rows();
    await insertRowAfterRefusing(first?.id ?? '', billId);

    await issueAt('2027-03-05 14:10');

    expect(await rows()).toMatchObject([
      { id: first?.id, state: 'authorised', providerInvoiceId: invoice.id },
    ]);
    await onlyAtProvider();
  });

  async function insertRowAfterRefusing(rowId: string, billId: string) {
    await db
      .update(serviceInvoice)
      .set({ state: 'refused' })
      .where(eq(serviceInvoice.id, rowId));
    await insertRow({ billId, createdAt: '2027-03-05 14:00' });
  }

  /** A second live one of the row's reference, listed only after the first died. */
  async function secondOf(rowId: string, wallClock: string) {
    at(wallClock);
    const { invoiceId } = await fake.issue({
      ...issueInputFor(rowId),
      issueOn: '2027-03-05' as never,
    });
    await fake.authorise({ invoiceId });
    return invoiceId;
  }

  /** The row holds the second one, clean, and two more runs leave both alone. */
  async function expectTakenOver(rowId: string, second: string) {
    steerable.reset();
    await issueAt('2027-03-05 14:10');
    await issueAt('2027-03-05 14:20');
    await issueAt('2027-03-05 14:30');
    expect(steerable.inputsOf('issue')).toEqual([]);
    expect(steerable.inputsOf('cancel')).toEqual([]);
    expect(await rows()).toMatchObject([
      {
        id: rowId,
        state: 'authorised',
        providerInvoiceId: second,
        sentAt: date('2027-03-05 14:10'),
        cancelRequestedAt: null,
        cancelDeniedAt: null,
      },
    ]);
    expect(await atProvider()).toHaveLength(2);
  }

  it('makes none when its own was refused and another of its reference is live', async () => {
    await refusedThenAsked();
    const rowId = (await rows())[0]?.id ?? '';
    await expectTakenOver(rowId, await secondOf(rowId, '2027-03-05 14:05'));
  });

  it('makes none when its own was cancelled as asked and another of its reference is live', async () => {
    const { billId, invoiceId, rowId } = await authorisedBill();
    await requestCancel(rowId, '2027-03-05 13:00');
    await issueAt('2027-03-05 13:10');
    await fake.finishCancellation({ invoiceId });
    await issueAt('2027-03-05 13:20');
    expect(await states()).toEqual(['cancelled']);
    await insertRow({ billId, createdAt: '2027-03-05 14:00' });
    await expectTakenOver(rowId, await secondOf(rowId, '2027-03-05 14:05'));
  });

  it('makes none when one is cancelled while the Bill stays paid', async () => {
    const { invoiceId, rowId } = await authorisedBill();
    await requestCancel(rowId, '2027-03-05 13:00');
    await issueAt('2027-03-05 13:10');
    await fake.finishCancellation({ invoiceId });
    await issueAt('2027-03-05 13:20');
    await issueAt('2027-03-05 13:30');
    expect(await states()).toEqual(['cancelled']);
    await onlyAtProvider();
  });

  it('makes one when it was paid again before the cancellation finished', async () => {
    const { billId, invoiceId, rowId } = await authorisedBill();
    await refund(billId, '2027-03-08 09:00');
    await requestCancel(rowId, '2027-03-08 10:00');
    await issueAt('2027-03-08 10:10');
    await payAgain(billId, '2027-03-08 11:00');
    await issueAt('2027-03-08 11:10');
    expect(await atProvider()).toHaveLength(1);

    await fake.finishCancellation({ invoiceId });
    await issueAt('2027-03-08 12:00');
    await issueAt('2027-03-08 12:10');
    await issueAt('2027-03-08 12:20');

    expect(await rows()).toMatchObject([
      { state: 'cancelled' },
      { state: 'sent', origin: 'job' },
    ]);
    expect(await atProvider()).toHaveLength(2);
  });

  it('makes none for a payment learnt before the cancellation was requested', async () => {
    const { billId, invoiceId, rowId } = await authorisedBill();
    await refund(billId, '2027-03-08 09:00');
    await payAgain(billId, '2027-03-08 09:30');
    await requestCancel(rowId, '2027-03-08 10:00');
    await issueAt('2027-03-08 10:10');
    await fake.finishCancellation({ invoiceId });
    await issueAt('2027-03-08 12:00');
    await issueAt('2027-03-08 12:10');
    expect(await states()).toEqual(['cancelled']);
  });

  /**
   * The first refused, its replacement authorised and then cancelled on a
   * refund, the Bill paid again, and the first found valid after all.
   */
  async function olderKeptBesideCancelled() {
    const { billId } = await refusedThenAsked();
    await issueAt('2027-03-05 14:10');
    const replacement = (await atProvider())[1]?.id ?? '';
    await fake.authorise({ invoiceId: replacement });
    await issueAt('2027-03-05 14:20');
    const [older, newer] = await rows();
    await refund(billId, '2027-03-08 09:00');
    await requestCancel(newer?.id ?? '', '2027-03-08 10:00');
    await issueAt('2027-03-08 10:10');
    await fake.finishCancellation({ invoiceId: replacement });
    await issueAt('2027-03-08 10:20');
    await payAgain(billId, '2027-03-08 11:00');
    const second = await secondOf(older?.id ?? '', '2027-03-08 11:05');
    await issueAt('2027-03-08 11:10');
    expect(await rows()).toMatchObject([
      { state: 'authorised', providerInvoiceId: second },
      { state: 'cancelled', providerInvoiceId: replacement },
    ]);
    steerable.reset();
    return second;
  }

  it('fails no run while an older one is live beside a newer cancelled one', async () => {
    await olderKeptBesideCancelled();
    await issueAt('2027-03-08 11:20');
    await issueAt('2027-03-08 11:30');
    expect(steerable.inputsOf('issue')).toEqual([]);
    expect(await states()).toEqual(['authorised', 'cancelled']);
  });

  it('makes none when that older one is cancelled too and the Bill stays paid', async () => {
    const second = await olderKeptBesideCancelled();
    await fake.finishCancellation({ invoiceId: second });
    await checkAt('2027-03-09 03:00');
    expect(await states()).toEqual(['cancelled', 'cancelled']);
    await issueAt('2027-03-09 03:10');
    await issueAt('2027-03-09 03:20');
    expect(steerable.inputsOf('issue')).toEqual([]);
    expect(await states()).toEqual(['cancelled', 'cancelled']);
  });

  it('keeps the first when refunded, paid again and never cancelled', async () => {
    const { billId, rowId } = await authorisedBill();
    await refund(billId, '2027-03-08 09:00');
    await issueAt('2027-03-08 09:10');
    await payAgain(billId, '2027-03-08 11:00');
    await issueAt('2027-03-08 11:10');
    expect(await rows()).toMatchObject([{ id: rowId, state: 'authorised' }]);
    await onlyAtProvider();
  });

  it('notes a denied cancellation, stays authorised, and asks no more', async () => {
    const { invoiceId, rowId } = await authorisedBill();
    await requestCancel(rowId, '2027-03-05 13:00');
    await issueAt('2027-03-05 13:10');
    await fake.denyCancellation({ invoiceId });
    await issueAt('2027-03-05 13:20');
    await issueAt('2027-03-05 13:30');
    expect(await rows()).toMatchObject([
      {
        state: 'authorised',
        cancelRequestedAt: date('2027-03-05 13:00'),
        cancelDeniedAt: date('2027-03-05 13:20'),
      },
    ]);
    expect(steerable.inputsOf('cancel')).toEqual([{ invoiceId }]);
  });
});
