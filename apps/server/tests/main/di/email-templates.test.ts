import { describe, expect, it } from 'vitest';
import { emailTemplates } from '@/main/di/email-templates';
import { billingEmailTemplates } from '@/modules/billing/infrastructure/services/billing-email-templates';
import type { CoreEmailPayload } from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type { EmailTemplates } from '@/modules/core/domain/contracts/infrastructure/email-templates';
import { coreEmailTemplates } from '@/modules/core/infrastructure/services/core-email-templates';
import { TemplateEmailPreparer } from '@/modules/core/infrastructure/services/template-email-preparer';
import { schedulingEmailTemplates } from '@/modules/scheduling/infrastructure/services/scheduling-email-templates';

/** The 21 kinds of spec #1542, by owning Module. */
const schedulingKinds = [
  'availability.opened',
  'availability.reminder',
  'schedule.published',
  'schedule.updated',
  'cycle.ready-to-prepare',
  'event.changed',
  'event.cancelled',
  'swap.request',
  'swap-request.answered',
  'swap-request.covered',
  'swap-request.placed',
];
const coreKinds = [
  'invitation.chained',
  'invitation.church-bootstrap',
  'invitation.ministry',
  'invitation.verification-code',
  'auth.password-reset',
  'auth.account-deleted',
  'ministry.added',
  'ministry.removed',
  'ministry.leader-level-changed',
  'transfer.ministry-digest',
  'transfer.leaderless-ministry',
  'ownership-transfer.started',
  'ownership-transfer.completed',
  'ownership-transfer.cancelled',
];

/** Specs #1550, #1551, #1552, #1554 and #1555's billing emails, in the order the Module lists them. */
const billingKinds = [
  'billing.trial-ending',
  'billing.courtesy-ending',
  'billing.member-range-approaching',
  'billing.member-range-crossed',
  'billing.price-change',
  'billing.terms-version',
  'billing.module-data-deletion',
  'billing.bill-issued',
  'billing.payment-confirmed',
  'billing.payment-attempt-failed',
  'billing.pix-automatic-unavailable',
  'billing.payment-method-stopped',
  'billing.payment-method-on-file',
  'billing.bill-overdue',
  'billing.bill-reopened',
  'billing.debt-still-owed',
  'billing.lock-applied',
  'billing.module-turned-off-automatically',
];

describe('email templates', () => {
  it('has a template for every registered email kind, in its own Module', () => {
    expect(Object.keys(schedulingEmailTemplates).sort()).toEqual(
      [...schedulingKinds].sort(),
    );
    expect(Object.keys(coreEmailTemplates).sort()).toEqual(
      [...coreKinds].sort(),
    );
    expect(Object.keys(billingEmailTemplates)).toEqual(billingKinds);
    expect(
      emailTemplates.flatMap((templates) => Object.keys(templates)).sort(),
    ).toEqual([...coreKinds, ...schedulingKinds, ...billingKinds].sort());
  });

  it('fails typecheck when a Module leaves a kind without a template', () => {
    const { 'auth.password-reset': _left, ...rest } = coreEmailTemplates;
    // @ts-expect-error a Module's list names every kind it sends
    const missing: EmailTemplates<CoreEmailPayload> = rest;
    expect(Object.keys(missing)).not.toContain('auth.password-reset');
  });

  it('refuses an unknown kind instead of sending it blank', () => {
    const preparer = new TemplateEmailPreparer({
      from: 'church@example.com',
      appName: 'Church',
      templates: emailTemplates,
    });
    const prepareUnknown = () =>
      preparer.prepare({
        payload: { kind: 'unknown.kind', to: 'member@example.com' },
        locale: 'en',
      });
    expect(prepareUnknown).toThrow('No email template for');
    // ADR-0014: the message reaches logs, so it never carries the address.
    expect(prepareUnknown).not.toThrow('member@example.com');
  });
});
