import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';

const BILLS_EXPECTED = {
  signedOut: denied(401, 'UNAUTHORIZED'),
  noChurch: denied(403, 'FORBIDDEN'),
  churchOwner: allowed(200),
  // Bills are withheld from Admins: only the Owner and Finance see them.
  churchAdmin: denied(403, 'FORBIDDEN'),
  ministryAdmin: denied(403, 'FORBIDDEN'),
  leader: denied(403, 'FORBIDDEN'),
  member: denied(403, 'FORBIDDEN'),
  financeOnly: allowed(200),
  volunteer: denied(403, 'FORBIDDEN'),
  // Igreja Colheita's Admin is its Owner: her own Church's profile.
  secondChurchAdmin: allowed(200),
  staleMembership: denied(403, 'FORBIDDEN'),
} as const;

/** The Active Church's Billing Profile (spec #1551, section 12). */
export const billingRows = defineRowGroup<Record<string, never>>({
  name: 'Billing',
  targets: async () => ({}),
  operations: [
    {
      method: 'GET',
      route: '/api/v1/billing/profile',
      operationId: 'getBillingProfile',
      target: "the Active Church's Billing Profile, or its prefill",
      request: () => ({}),
      expected: BILLS_EXPECTED,
    },
    {
      method: 'PUT',
      route: '/api/v1/billing/profile',
      operationId: 'saveBillingProfile',
      target: "the Active Church's Billing Profile, saved with a CPF",
      request: () => ({
        body: {
          legalName: 'Igreja Semente',
          documentType: 'cpf',
          document: '529.982.247-25',
          email: 'tesouraria@semente.test',
          address: {
            street: 'Rua das Flores',
            number: '120',
            complement: null,
            bairro: 'Centro',
            city: 'Campinas',
            uf: 'SP',
            cep: '13010001',
          },
        },
      }),
      expected: BILLS_EXPECTED,
    },
  ],
});
