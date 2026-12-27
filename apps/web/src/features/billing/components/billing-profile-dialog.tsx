import { m } from '@church/i18n/messages';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useSaveBillingProfile } from '../billing-queries';
import type {
  BillingProfileDialogProps,
  BillingProfileDraft,
  CepFillStatus,
} from './billing-profile.types';
import {
  bodyOf,
  draftOf,
  fieldsFromCep,
  missingFields,
  UFS,
} from './billing-profile-form';
import { useCepFill } from './use-cep-fill';
import { IconInputField } from '@/components/icon-input-field';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { CepAddress } from '@/shared/church-settings/cep-client.types';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';

const DOCUMENT_TYPES = [
  { value: 'cnpj', label: () => m.billing_profile_cnpj() },
  { value: 'cpf', label: () => m.billing_profile_cpf() },
] as const;

/** Under the CEP: what it does, then how the lookup went. */
const CEP_TEXT: Record<CepFillStatus, () => string> = {
  idle: m.billing_profile_cep_hint,
  loading: m.church_settings_address_search_loading,
  filled: m.billing_profile_cep_filled,
  notFound: m.church_settings_address_cep_not_found,
  failed: m.church_settings_address_cep_failed,
};

/** With more left than these, naming each would repeat the form. */
const NAMED_MISSING_FIELDS = 3;

/** The Billing Profile's edit dialog: who pays beside the address on a desktop. */
export function BillingProfileDialog({
  profile,
  onClose,
}: BillingProfileDialogProps) {
  const [draft, setDraft] = useState(() => draftOf({ profile }));
  const [documentRefused, setDocumentRefused] = useState(false);
  const save = useSaveBillingProfile();
  const body = bodyOf({ draft });
  const missing = missingFields({ draft });
  const missingId = useId();
  const set = (fields: Partial<BillingProfileDraft>) => {
    setDraft((current) => ({ ...current, ...fields }));
    if ('document' in fields || 'documentType' in fields) {
      setDocumentRefused(false);
    }
  };
  /** What the person typed in the address, and what a CEP put there. */
  const typed = useRef(new Set<string>());
  const filled = useRef(new Set<string>());
  const type = (fields: Partial<BillingProfileDraft>) => {
    for (const field of Object.keys(fields)) typed.current.add(field);
    set(fields);
  };
  const cepInput = useRef<HTMLInputElement>(null);
  const streetInput = useRef<HTMLInputElement>(null);
  const numberInput = useRef<HTMLInputElement>(null);
  const fill = (found: CepAddress) => {
    const known = { typed: typed.current, filled: new Set(filled.current) };
    for (const field of ['street', 'bairro', 'city', 'uf'] as const) {
      if (found[field]) filled.current.add(field);
    }
    setDraft((current) => ({
      ...current,
      ...fieldsFromCep({ ...known, draft: current, found }),
    }));
    // On to what the CEP can't say, unless the person has moved on already.
    if (document.activeElement !== cepInput.current) return;
    (found.street ? numberInput : streetInput).current?.focus();
  };
  const cepFill = useCepFill({
    initialCep: draft.street ? draft.cep : '',
    onFound: fill,
  });
  const isFilling = cepFill.status === 'loading';
  const cepFailed =
    cepFill.status === 'notFound' || cepFill.status === 'failed';
  const cepTextId = useId();
  const submit = () => {
    if (!body) return;
    save.mutate(body, {
      onSuccess: () => {
        toast.success(m.billing_profile_saved_toast());
        onClose();
      },
      onError: (error) => {
        if (requestErrorCode({ error }) === 'DOCUMENT_INVALID') {
          setDocumentRefused(true);
          return;
        }
        toast.error(requestErrorMessage(error));
      },
    });
  };
  const typeLabel = DOCUMENT_TYPES.find(
    ({ value }) => value === draft.documentType,
  )?.label;

  return (
    <ResponsiveFormSurface
      open
      wide
      onOpenChange={(open) => (open ? undefined : onClose())}
      closeDisabled={save.isPending}
      title={m.billing_profile_title()}
      // Until a first save, it also reaches unpaid Bills with no payer (Q3).
      description={
        profile.saved
          ? m.billing_profile_dialog_description()
          : m.billing_profile_dialog_description_unsaved()
      }
      footer={
        <>
          {missing.length > 0 ? (
            <p
              id={missingId}
              className="text-pretty text-muted-foreground text-sm sm:mr-auto sm:self-center"
              data-testid="billing-profile-missing"
            >
              {missing.length > NAMED_MISSING_FIELDS
                ? m.billing_profile_missing_many()
                : m.billing_profile_missing_fields({
                    fields: missing.join(', '),
                  })}
            </p>
          ) : null}
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
            {m.church_settings_address_cancel()}
          </Button>
          <Button
            // Never a new CEP beside the old street.
            disabled={!body || save.isPending || isFilling}
            aria-describedby={missing.length > 0 ? missingId : undefined}
            onClick={submit}
          >
            {m.billing_profile_save()}
          </Button>
        </>
      }
    >
      {/* Who pays, then the address. */}
      <div className="grid items-start gap-4 pt-2 md:grid-cols-2 md:gap-6 md:pt-0">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <IconInputField
              label={m.billing_profile_legal_name()}
              value={draft.legalName}
              autoComplete="organization"
              onChange={(event) => set({ legalName: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="font-medium text-sm">
              {m.billing_profile_document_type()}
            </Label>
            <Select
              value={draft.documentType}
              onValueChange={(value) =>
                set({
                  documentType:
                    value === 'cpf' || value === 'cnpj' ? value : '',
                })
              }
            >
              <SelectTrigger
                aria-label={m.billing_profile_document_type()}
                className="w-full"
              >
                <SelectValue
                  placeholder={m.billing_profile_document_type_placeholder()}
                >
                  {typeLabel?.()}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {DOCUMENT_TYPES.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <IconInputField
            label={typeLabel?.() ?? m.billing_profile_document()}
            value={draft.document}
            error={
              documentRefused ? m.billing_profile_document_invalid() : undefined
            }
            autoCapitalize="characters"
            onChange={(event) => set({ document: event.target.value })}
          />
          <div className="sm:col-span-2">
            <IconInputField
              label={m.billing_profile_email()}
              hint={m.billing_profile_email_hint()}
              type="email"
              value={draft.email}
              autoComplete="email"
              onChange={(event) => set({ email: event.target.value })}
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <IconInputField
                ref={cepInput}
                label={m.church_settings_address_cep()}
                value={draft.cep}
                inputMode="numeric"
                autoComplete="postal-code"
                aria-describedby={cepTextId}
                onChange={(event) => {
                  set({ cep: event.target.value });
                  cepFill.change(event.target.value);
                }}
              />
            </div>
            <p
              id={cepTextId}
              role="status"
              className={cn(
                'text-sm',
                cepFailed ? 'text-destructive' : 'text-muted-foreground',
              )}
              data-testid="billing-profile-cep-status"
            >
              {CEP_TEXT[cepFill.status]()}
            </p>
          </div>
          <div className="sm:col-span-2">
            <IconInputField
              ref={streetInput}
              label={m.church_settings_address_street()}
              value={draft.street}
              autoComplete="address-line1"
              onChange={(event) => type({ street: event.target.value })}
            />
          </div>
          <IconInputField
            ref={numberInput}
            label={m.church_settings_address_number()}
            value={draft.number}
            onChange={(event) => type({ number: event.target.value })}
          />
          <IconInputField
            label={m.church_settings_address_complement()}
            hint={m.church_settings_address_optional()}
            value={draft.complement}
            onChange={(event) => type({ complement: event.target.value })}
          />
          <IconInputField
            label={m.church_settings_address_bairro()}
            value={draft.bairro}
            onChange={(event) => type({ bairro: event.target.value })}
          />
          <IconInputField
            label={m.church_settings_address_city()}
            value={draft.city}
            autoComplete="address-level2"
            onChange={(event) => type({ city: event.target.value })}
          />
          <div className="space-y-1.5">
            <Label className="font-medium text-sm">
              {m.church_settings_address_uf()}
            </Label>
            <Select
              value={draft.uf}
              onValueChange={(uf) =>
                type({ uf: UFS.find((known) => known === uf) ?? '' })
              }
            >
              <SelectTrigger
                aria-label={m.church_settings_address_uf()}
                className="w-full"
              >
                <SelectValue
                  placeholder={m.church_settings_address_uf_placeholder()}
                >
                  {draft.uf || undefined}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {UFS.map((uf) => (
                  <SelectItem key={uf} value={uf}>
                    {uf}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
    </ResponsiveFormSurface>
  );
}
