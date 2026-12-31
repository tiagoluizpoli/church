import { m } from '@church/i18n/messages';
import { useId, useState } from 'react';
import type { BillingProfilePanelProps } from './billing-profile.types';
import { BillingProfileDialog } from './billing-profile-dialog';
import { addressLine, maskedDocument } from './billing-profile-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/** Dados de cobrança: the saved Billing Profile, or the prefill marked not saved. */
export function BillingProfilePanel({
  profile,
  isAskedAbove,
}: BillingProfilePanelProps) {
  const titleId = useId();
  const [editing, setEditing] = useState(false);
  const { access } = useCallerCapabilities({ onlyWatches: true });
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const mayChange = access.can({
    permission: 'billing:bills.change',
    record: { churchId },
  });
  const { saved, legalName, documentType, document, email, address } = profile;
  const known = legalName !== null || document !== null || address !== null;
  const rows = [
    { term: m.billing_profile_legal_name(), detail: legalName },
    {
      term:
        documentType === 'cpf'
          ? m.billing_profile_cpf()
          : documentType === 'cnpj'
            ? m.billing_profile_cnpj()
            : m.billing_profile_document(),
      detail: document === null ? null : maskedDocument({ document }),
    },
    { term: m.billing_profile_email(), detail: email },
    {
      term: m.billing_profile_address(),
      detail: address === null ? null : addressLine({ address }),
    },
  ];

  return (
    <section
      aria-labelledby={titleId}
      className="surface-panel workspace-panel-lg space-y-4"
      data-testid="billing-profile"
    >
      <div className="space-y-1">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 id={titleId} className="workspace-section-title">
              {m.billing_profile_title()}
            </h2>
            {saved ? null : (
              <Badge variant="secondary">{m.billing_profile_not_saved()}</Badge>
            )}
          </div>
          {mayChange && (saved || known || !isAskedAbove) ? (
            <Button
              variant="outline"
              className="min-h-11 shrink-0 md:min-h-0"
              onClick={() => setEditing(true)}
            >
              {saved || known
                ? m.billing_profile_edit()
                : m.billing_profile_add()}
            </Button>
          ) : null}
        </div>
        {saved ? null : (
          <p className="text-pretty text-muted-foreground text-sm">
            {known
              ? m.billing_profile_prefill_note()
              : m.billing_profile_empty()}
          </p>
        )}
      </div>
      {known ? (
        <dl className="grid gap-3 sm:grid-cols-2">
          {rows.map(({ term, detail }) => (
            <div key={term} className="min-w-0 space-y-0.5">
              <dt className="text-muted-foreground text-sm">{term}</dt>
              <dd className="break-words font-medium text-sm">
                {detail ?? m.billing_profile_missing()}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {editing && mayChange ? (
        <BillingProfileDialog
          profile={profile}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </section>
  );
}
