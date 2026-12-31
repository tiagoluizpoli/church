import { parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { InvoicePayer } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import {
  invoiceDescription,
  invoiceObservations,
  invoicePayerOf,
} from '@/modules/billing/domain/services/invoice/invoice-content';

const MARCH = parseCalendarDay({ value: '2027-03-01' });

describe('what an invoice says', () => {
  it('names the month and the Module', () => {
    expect(
      invoiceDescription({
        month: MARCH,
        moduleNames: ['Escala de voluntários'],
      }),
    ).toBe('Licença de uso do software — março/2027: Escala de voluntários');
  });

  it('names each Module once, a full and a pro-rated line alike', () => {
    expect(
      invoiceDescription({
        month: MARCH,
        moduleNames: ['Escala de voluntários', 'Kids', 'Escala de voluntários'],
      }),
    ).toBe(
      'Licença de uso do software — março/2027: Escala de voluntários, Kids',
    );
  });

  it('observes which Bill it is for', () => {
    expect(invoiceObservations({ month: MARCH })).toBe('Fatura de março/2027');
  });
});

describe('whose data an invoice carries', () => {
  // Made-up payers: neither document is a real person's or company's.
  const ADDRESS = {
    street: 'Rua das Flores',
    number: '120',
    complement: null,
    bairro: 'Centro',
    city: 'Campinas',
    uf: 'SP',
    cep: '13010001',
  } as const;
  const SNAPSHOT: InvoicePayer = {
    legalName: 'Igreja Semente',
    documentType: 'cnpj',
    document: '11222333000181',
    address: ADDRESS,
  };
  const CORRECTED = {
    legalName: 'Igreja Semente Viva',
    documentType: 'cnpj',
    document: '11222333000181',
    email: 'tesouraria@semente.test',
    address: { ...ADDRESS, cep: '13010002' },
  } as const;

  it('is the corrected profile for an operator replacement with the same document', () => {
    expect(
      invoicePayerOf({
        snapshot: SNAPSHOT,
        profile: CORRECTED,
        origin: 'operator',
        isReplacement: true,
      }),
    ).toEqual({
      legalName: 'Igreja Semente Viva',
      documentType: 'cnpj',
      document: '11222333000181',
      address: { ...ADDRESS, cep: '13010002' },
    });
  });

  it.each([
    [
      'another document in the profile',
      {
        profile: { ...CORRECTED, document: '99888777000166' },
        origin: 'operator' as const,
        isReplacement: true,
      },
    ],
    [
      "the job's replacement",
      { profile: CORRECTED, origin: 'job' as const, isReplacement: true },
    ],
    [
      "an operator's first try",
      { profile: CORRECTED, origin: 'operator' as const, isReplacement: false },
    ],
    [
      'no profile, its Church deleted',
      { profile: null, origin: 'operator' as const, isReplacement: true },
    ],
  ])('is the snapshot with %s', (_name, facts) => {
    expect(invoicePayerOf({ snapshot: SNAPSHOT, ...facts })).toEqual(SNAPSHOT);
  });
});
