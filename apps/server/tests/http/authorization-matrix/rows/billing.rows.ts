import { bill, fakeProviderInvoice, serviceInvoice } from '@church/db';
import {
  allowed,
  defineRowGroup,
  denied,
} from '@/tests/http/authorization-matrix/matrix';
import { testDb } from '@/tests/integration/repositories/setup';

interface BillingTargets {
  churchId: string;
}

/** An unpaid Bill of Igreja Semente, issued this month, whose charge isn't created yet. */
const UNCHARGED_BILL_ID = '6f1b6a52-6a3e-4f4e-9b8c-3d2a1e0f1789';

async function issueUnchargedBill({ churchId }: BillingTargets): Promise<void> {
  await testDb
    .insert(bill)
    .values({
      id: UNCHARGED_BILL_ID,
      churchId,
      month: new Date('2020-01-01T00:00:00Z'),
      issuedAt: new Date('2020-01-01T03:00:00Z'),
      dueOn: new Date('2020-01-10T00:00:00Z'),
      memberCount: 40,
      memberRange: 1,
      memberRangeFrom: 0,
      memberRangeUpTo: 100,
      totalCentavos: 9900,
      churchName: 'Igreja Semente',
      status: 'unpaid',
    })
    .onConflictDoNothing();
}

/** A paid Bill of Igreja Semente with an authorised Service Invoice. */
const INVOICED_BILL_ID = '6f1b6a52-6a3e-4f4e-9b8c-3d2a1e0f1957';
const INVOICE_ID = '6f1b6a52-6a3e-4f4e-9b8c-3d2a1e0f1958';

async function issueInvoicedBill({ churchId }: BillingTargets): Promise<void> {
  const issuedAt = new Date('2020-02-01T03:00:00Z');
  await testDb
    .insert(bill)
    .values({
      id: INVOICED_BILL_ID,
      churchId,
      month: new Date('2020-02-01T00:00:00Z'),
      issuedAt,
      dueOn: new Date('2020-02-10T00:00:00Z'),
      memberCount: 40,
      memberRange: 1,
      memberRangeFrom: 0,
      memberRangeUpTo: 100,
      totalCentavos: 9900,
      churchName: 'Igreja Semente',
      status: 'paid',
      paidOn: new Date('2020-02-05T00:00:00Z'),
    })
    .onConflictDoNothing();
  await testDb
    .insert(fakeProviderInvoice)
    .values({
      id: INVOICE_ID,
      reference: `church-nfse-${INVOICE_ID}`,
      customerReference: `church-nfse-payer-${INVOICED_BILL_ID}`,
      amountCents: 9900,
      issuedOn: new Date('2020-02-05T00:00:00Z'),
      state: 'authorised',
      createdAt: issuedAt,
    })
    .onConflictDoNothing();
  await testDb
    .insert(serviceInvoice)
    .values({
      id: INVOICE_ID,
      billId: INVOICED_BILL_ID,
      provider: 'fake',
      state: 'authorised',
      origin: 'job',
      createdAt: issuedAt,
      sentAt: issuedAt,
      providerInvoiceId: INVOICE_ID,
    })
    .onConflictDoNothing();
}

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

/** Past the permission, Pix Automático is off in every environment until ticket 12 (#1796). */
const PIX_AUTOMATIC_EXPECTED = {
  ...BILLS_EXPECTED,
  churchOwner: denied(409, 'PIX_AUTOMATIC_OFF'),
  financeOnly: denied(409, 'PIX_AUTOMATIC_OFF'),
  secondChurchAdmin: denied(409, 'PIX_AUTOMATIC_OFF'),
} as const;

/** The Active Church's Billing Profile, Bills and Faturamento (spec #1551, section 12). */
export const billingRows = defineRowGroup<BillingTargets>({
  name: 'Billing',
  targets: async ({ seeded }) => ({ churchId: seeded.church.id }),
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
    {
      method: 'GET',
      route: '/api/v1/billing/bills/{billId}/payment',
      operationId: 'getBillPayment',
      target: "an unpaid Bill of Igreja Semente whose charge isn't created yet",
      arrange: issueUnchargedBill,
      request: () => ({ params: { billId: UNCHARGED_BILL_ID } }),
      expected: {
        ...BILLS_EXPECTED,
        // Past the permission: a Bill with no payable charge can't be paid yet.
        churchOwner: denied(409, 'BILL_NOT_PAYABLE'),
        financeOnly: denied(409, 'BILL_NOT_PAYABLE'),
        // Igreja Colheita's Owner: another Church's Bill isn't found.
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/billing/bills/{billId}/receipt',
      operationId: 'getBillReceipt',
      target: 'an unpaid Bill of Igreja Semente, with no receipt yet',
      arrange: issueUnchargedBill,
      request: () => ({ params: { billId: UNCHARGED_BILL_ID } }),
      expected: {
        ...BILLS_EXPECTED,
        // Past the permission: a Bill nobody paid has no receipt.
        churchOwner: denied(409, 'BILL_RECEIPT_NOT_AVAILABLE'),
        financeOnly: denied(409, 'BILL_RECEIPT_NOT_AVAILABLE'),
        // Igreja Colheita's Owner: another Church's Bill isn't found.
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/billing/bills/{billId}/status',
      operationId: 'getBillStatus',
      target: 'an unpaid Bill of Igreja Semente',
      arrange: issueUnchargedBill,
      request: () => ({ params: { billId: UNCHARGED_BILL_ID } }),
      expected: {
        ...BILLS_EXPECTED,
        // Igreja Colheita's Owner: another Church's Bill isn't found.
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/billing/bills/{billId}/service-invoice',
      operationId: 'getServiceInvoiceDownload',
      target: 'an authorised Service Invoice of Igreja Semente',
      arrange: issueInvoicedBill,
      request: () => ({ params: { billId: INVOICED_BILL_ID } }),
      expected: {
        ...BILLS_EXPECTED,
        // Igreja Colheita's Owner: another Church's Bill isn't found.
        secondChurchAdmin: denied(404, 'NOT_FOUND'),
      },
    },
    {
      method: 'GET',
      route: '/api/v1/billing/standing',
      operationId: 'getBillingStanding',
      target: "the Active Church's overdue Bills and their Grace Period dates",
      request: () => ({}),
      expected: BILLS_EXPECTED,
    },
    {
      method: 'GET',
      route: '/api/v1/billing',
      operationId: 'getBilling',
      target: "the Active Church's current Bill, payment method and alerts",
      request: () => ({}),
      expected: BILLS_EXPECTED,
    },
    {
      method: 'GET',
      route: '/api/v1/billing/bills',
      operationId: 'listBills',
      target: "the Active Church's Bills before this month",
      request: () => ({}),
      expected: BILLS_EXPECTED,
    },
    {
      method: 'POST',
      route: '/api/v1/billing/pix-automatic',
      operationId: 'startPixAutomatic',
      target: "the Active Church's Pix Automático, with the setting off",
      request: () => ({}),
      expected: PIX_AUTOMATIC_EXPECTED,
    },
    {
      method: 'DELETE',
      route: '/api/v1/billing/pix-automatic',
      operationId: 'cancelPixAutomatic',
      target: "the Active Church's Pix Automático, with the setting off",
      request: () => ({}),
      expected: PIX_AUTOMATIC_EXPECTED,
    },
  ],
});
