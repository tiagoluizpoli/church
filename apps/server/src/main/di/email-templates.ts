import { billingEmailTemplates } from '@/modules/billing/infrastructure/services/billing-email-templates';
import { coreEmailTemplates } from '@/modules/core/infrastructure/services/core-email-templates';
import { schedulingEmailTemplates } from '@/modules/scheduling/infrastructure/services/scheduling-email-templates';

/** Each Module's email wording, handed to every preparer. */
export const emailTemplates = [
  coreEmailTemplates,
  schedulingEmailTemplates,
  billingEmailTemplates,
];
