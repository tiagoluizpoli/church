import { fakeProviderInvoice } from '@church/db';
import {
  now,
  parseCalendarDay,
  parseInstant,
  resetClock,
  setTestClock,
  today,
} from '@lunalabs/time';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ProviderInvoiceState } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import { DbFakeInvoiceProvider } from '@/modules/billing/infrastructure/services/fake-invoice-provider';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { describeInvoiceProviderContract } from '@/tests/modules/billing/domain/contracts/infrastructure/invoice-provider.contract';

/** 12:00 in São Paulo on Friday 5 March 2027. */
const NOON_IN_SAO_PAULO = parseInstant({ value: '2027-03-05T15:00:00Z' });

let fake: DbFakeInvoiceProvider;

const setUp = async () => {
  await truncateAll();
  setTestClock({ instant: NOON_IN_SAO_PAULO });
  fake = new DbFakeInvoiceProvider({ db: testDb });
  return fake;
};

afterEach(() => {
  resetClock();
});

describeInvoiceProviderContract({
  name: 'fake',
  subject: {
    setUp,
    today: () => today({ instant: now(), timeZone: 'America/Sao_Paulo' }),
    authorise: async (input) => {
      await fake.authorise(input);
    },
    refuse: async (input) => {
      await fake.refuse(input);
    },
    finishCancellation: async (input) => {
      await fake.finishCancellation(input);
    },
    denyCancellation: async (input) => {
      await fake.denyCancellation(input);
    },
  },
});

describe("the fake's controls", () => {
  beforeEach(setUp);

  const insertIn = async (state: ProviderInvoiceState) => {
    const [row] = await testDb
      .insert(fakeProviderInvoice)
      .values({
        reference: 'church-nfse-control',
        customerReference: 'church-nfse-payer-control',
        amountCents: 9900,
        issuedOn: new Date('2027-03-05T00:00:00Z'),
        state,
        createdAt: new Date('2027-03-05T15:00:00Z'),
      })
      .returning({ invoiceId: fakeProviderInvoice.id });
    return row ?? expect.fail('not written');
  };

  const STATES: ProviderInvoiceState[] = [
    'issuing',
    'authorised',
    'refused',
    'cancelling',
    'cancelled',
    'cancel-denied',
  ];
  const CONTROLS = [
    { control: 'authorise', to: 'authorised', from: ['issuing'] },
    { control: 'refuse', to: 'refused', from: ['issuing'] },
    {
      control: 'finishCancellation',
      to: 'cancelled',
      from: ['authorised', 'cancelling', 'cancel-denied'],
    },
    {
      control: 'denyCancellation',
      to: 'cancel-denied',
      from: ['authorised', 'cancelling'],
    },
  ] as const;

  it.each(
    CONTROLS.flatMap(({ control, to, from }) =>
      STATES.map((state) => ({
        control,
        state,
        to: (from as readonly string[]).includes(state) ? to : null,
      })),
    ),
  )('$control on one that is $state gives $to', async (row) => {
    const { control, state, to } = row;
    const input = await insertIn(state);
    if (to) {
      expect(await fake[control](input)).toMatchObject({ state: to });
    } else {
      await expect(fake[control](input)).rejects.toMatchObject({
        refusal: 'wrong-state',
        message: `Invoice ${input.invoiceId} is ${state}: no ${control}.`,
      });
    }
    expect(await fake.read(input)).toMatchObject({ state: to ?? state });
  });

  it('knows no invoice whose id is not one of its own', async () => {
    expect(await fake.read({ invoiceId: 'inv_from_elsewhere' })).toBeNull();
    await expect(
      fake.authorise({ invoiceId: 'inv_from_elsewhere' }),
    ).rejects.toMatchObject({ refusal: 'unknown-invoice' });
  });

  it("keeps none of the payer's data, the texts or the link", async () => {
    await fake.issue({
      reference: 'church-nfse-private',
      customer: {
        reference: 'church-nfse-payer-private',
        customerId: null,
        payer: {
          legalName: 'Ana Inventada',
          documentType: 'cpf',
          document: '52998224725',
          address: {
            street: 'Rua Inventada',
            number: '10',
            complement: null,
            bairro: 'Centro',
            city: 'São Paulo',
            uf: 'SP',
            cep: '01001000',
          },
        },
      },
      amountCentavos: 9900,
      issueOn: parseCalendarDay({ value: '2027-03-05' }),
      description: 'Texto da nota',
      observations: 'Observações da nota',
      taxValues: {
        serviceCode: 'MADE-UP-CODE',
        serviceName: 'Made-up service',
        retainIss: false,
        issRate: 11.5,
        otherRates: {
          pis: null,
          cofins: null,
          csll: null,
          inss: null,
          ir: null,
        },
        optionalCodes: {},
      },
    });
    expect(await testDb.select().from(fakeProviderInvoice)).toEqual([
      {
        id: expect.any(String),
        reference: 'church-nfse-private',
        customerReference: 'church-nfse-payer-private',
        amountCents: 9900,
        issuedOn: new Date('2027-03-05T00:00:00Z'),
        state: 'issuing',
        createdAt: new Date('2027-03-05T15:00:00Z'),
      },
    ]);
  });
});
