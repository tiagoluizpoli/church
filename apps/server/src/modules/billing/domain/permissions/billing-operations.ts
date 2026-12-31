import type { BillingAccess } from './billing-access';
import type { OperationDeclarations } from '@/modules/core/domain/permissions/operation-declaration';

/**
 * What each Billing operation asks for (spec #1543). Tests check it against the
 * OpenAPI document and the authorization matrix; it enforces nothing at runtime.
 */
export const billingOperations: OperationDeclarations<
  keyof BillingAccess['records']
> = {
  previewNextBill: { permission: 'billing:bills.view' },
  getBillingProfile: { permission: 'billing:bills.view' },
  saveBillingProfile: { permission: 'billing:bills.change' },
  getBillPayment: { permission: 'billing:bills.view' },
  getBillReceipt: { permission: 'billing:bills.view' },
  getServiceInvoiceDownload: { permission: 'billing:bills.view' },
  getBillingStanding: { permission: 'billing:bills.view' },
  getBilling: { permission: 'billing:bills.view' },
  listBills: { permission: 'billing:bills.view' },
  getBillStatus: { permission: 'billing:bills.view' },
  startPixAutomatic: { permission: 'billing:bills.change' },
  cancelPixAutomatic: { permission: 'billing:bills.change' },
};
