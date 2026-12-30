import { m } from '@church/i18n/messages';
import type {
  PaymentMethodPanelProps,
  PixAutomaticOptionProps,
} from './pix-automatic.types';
import {
  PixAutomaticCancelButton,
  PixAutomaticStartButton,
} from './pix-automatic-actions';
import { Badge } from '@/components/ui/badge';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/** The needs-attention amber of DESIGN.md, as the Encerrando badge wears it. */
const STOPPED_BADGE =
  'border-amber-600/40 bg-amber-500/8 text-amber-700 dark:text-amber-300';

/**
 * Pix Automático's option and state (spec #1551, section 10): set up by
 * paying the current Bill ("Pagar e ativar"), turned off by "Desativar".
 */
function PixAutomaticOption({
  state,
  canPay,
  nothingToPay,
}: PixAutomaticOptionProps) {
  const { access } = useCallerCapabilities({ onlyWatches: true });
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const mayChange = access.can({
    permission: 'billing:bills.change',
    record: { churchId },
  });
  const mayStart = state !== 'active';
  const mayCancel = state === 'pending' || state === 'active';
  // Pending is already set up: it only waits for the bank, so no next-Bill line.
  const setUpLater = state === 'not-set-up' || state === 'stopped';

  return (
    <div className="mt-3 space-y-2 border-t pt-3" data-testid="pix-automatic">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium text-sm">
          {m.billing_pix_automatic_name()}
        </h3>
        {state === 'active' ? (
          <Badge variant="outline">{m.billing_pix_automatic_active()}</Badge>
        ) : state === 'pending' ? (
          <Badge variant="secondary">{m.billing_pix_automatic_pending()}</Badge>
        ) : state === 'stopped' ? (
          <Badge variant="outline" className={STOPPED_BADGE}>
            {m.billing_pix_automatic_stopped()}
          </Badge>
        ) : null}
      </div>
      <p className="text-pretty text-muted-foreground text-sm">
        {state === 'active'
          ? m.billing_pix_automatic_active_detail()
          : state === 'pending'
            ? nothingToPay
              ? m.billing_pix_automatic_next_bill()
              : m.billing_pix_automatic_pending_detail()
            : state === 'stopped'
              ? m.billing_pix_automatic_stopped_detail()
              : m.billing_pix_automatic_about()}
      </p>
      {mayChange && setUpLater && !canPay ? (
        <p className="text-pretty text-muted-foreground text-sm">
          {m.billing_pix_automatic_next_bill()}
        </p>
      ) : null}
      {mayChange && ((mayStart && canPay) || mayCancel) ? (
        <div className="flex flex-wrap gap-2">
          {mayStart && canPay ? <PixAutomaticStartButton /> : null}
          {mayCancel ? <PixAutomaticCancelButton /> : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Forma de pagamento, only with the deployment's Pix Automático setting on (the
 * server then sends its state): with it off there is nothing to choose, and
 * Pagar agora names the ways to pay.
 */
export function PaymentMethodPanel({ billing }: PaymentMethodPanelProps) {
  const { paymentMethod, pixAutomatic, currentBill } = billing;
  if (pixAutomatic === null) return null;

  return (
    <section
      aria-label={m.billing_method_title()}
      className="surface-panel workspace-panel-lg space-y-1"
      data-testid="payment-method"
    >
      <h2 className="workspace-section-title">{m.billing_method_title()}</h2>
      <p className="text-pretty text-sm">
        {paymentMethod === 'pix-automatic'
          ? m.billing_method_pix_automatic()
          : m.billing_method_monthly()}
      </p>
      <PixAutomaticOption
        state={pixAutomatic}
        canPay={currentBill?.canPay ?? false}
        nothingToPay={currentBill?.standing === 'nothing-to-pay'}
      />
    </section>
  );
}
