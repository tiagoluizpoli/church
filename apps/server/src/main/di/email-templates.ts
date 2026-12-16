import { coreEmailTemplates } from '../../infrastructure/services/core-email-templates';
import { schedulingEmailTemplates } from '../../infrastructure/services/scheduling-email-templates';

/** Each Module's email wording, handed to every preparer. */
export const emailTemplates = [coreEmailTemplates, schedulingEmailTemplates];
