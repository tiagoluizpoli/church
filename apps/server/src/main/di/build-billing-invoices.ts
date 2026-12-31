import type {
  BillingInvoices,
  BuildBillingInvoicesInput,
} from './build-billing-invoices.types';
import { CheckInvoicesJob } from '@/modules/billing/application/check-invoices-job';
import { InvoiceAnswerWriter } from '@/modules/billing/application/invoice-answer-writer';
import { InvoiceFollower } from '@/modules/billing/application/invoice-follower';
import { InvoiceSender } from '@/modules/billing/application/invoice-sender';
import { IssueInvoicesJob } from '@/modules/billing/application/issue-invoices-job';
import { INVOICE_LOCALE } from '@/modules/billing/domain/services/invoice/invoice-content';
import { billingModuleName } from '@/modules/billing/infrastructure/services/billing-email-templates';

/** Billing's invoice side, built only with an invoice provider. */
export function buildBillingInvoices({
  config,
  invoiceProvider,
  invoiceSettings,
  repositories,
  services,
  logError,
}: BuildBillingInvoicesInput): BillingInvoices {
  const { serviceInvoiceRepository, billingProfileRepository, unitOfWork } =
    repositories;
  const { errorReporter } = services;
  const policy = config.billing;
  const answerWriter = new InvoiceAnswerWriter({
    serviceInvoiceRepository,
    unitOfWork,
  });
  const invoiceFollower = new InvoiceFollower({
    invoiceProvider,
    serviceInvoiceRepository,
    answerWriter,
    // As far back as payments look for refunds.
    listedDays: policy.reconcileReversalDays,
  });
  const invoiceSender = new InvoiceSender({
    invoiceProvider,
    serviceInvoiceRepository,
    billingProfileRepository,
    answerWriter,
    unitOfWork,
    moduleNameOf: (module) =>
      billingModuleName({ module, locale: INVOICE_LOCALE }),
  });
  return {
    jobs: [
      new IssueInvoicesJob({
        invoiceSettings,
        invoiceSender,
        invoiceFollower,
        serviceInvoiceRepository,
        errorReporter,
        policy,
        logError,
      }),
      new CheckInvoicesJob({
        invoiceSettings,
        invoiceFollower,
        serviceInvoiceRepository,
        errorReporter,
        policy,
        logError,
      }),
    ],
  };
}
