import { m } from '@church/i18n/messages';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  useCancelPixAutomatic,
  useReadBillsAgain,
  useStartPixAutomatic,
} from '../billing-queries';
import type { PixAutomaticStartDialogProps } from './pix-automatic.types';
import { PixSection } from './pix-section';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { RetryAlert } from '@/shared/components/retry-alert';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';

/** Refusals that another try can't change: the server's sentence says why. */
const SETTLED_REFUSALS = new Set(['PIX_AUTOMATIC_ACTIVE', 'BILL_NOT_PAYABLE']);

/**
 * Pagar e ativar's QR code: paying it pays the Bill and authorizes Pix
 * Automático at the payer's bank. Asked by the button, once each time it opens.
 */
function PixAutomaticStartDialog({
  start,
  onClose,
}: PixAutomaticStartDialogProps) {
  const readBillsAgain = useReadBillsAgain();
  const { data, error, mutate } = start;
  const code = requestErrorCode({ error });
  const isSettledRefusal = code !== undefined && SETTLED_REFUSALS.has(code);
  const close = () => {
    readBillsAgain();
    onClose();
  };

  return (
    <ResponsiveFormSurface
      open
      medium
      onOpenChange={(open) => (open ? undefined : close())}
      title={m.billing_pix_automatic_start()}
      description={
        data
          ? m.billing_pix_automatic_start_summary({
              amount: formatCentavos({ centavos: data.totalCentavos }),
            })
          : m.billing_pix_automatic_start_description()
      }
      data-testid="pix-automatic-dialog"
    >
      {data ? (
        <div className="pt-2 md:pt-0">
          <PixSection pix={data.pix} />
        </div>
      ) : isSettledRefusal ? (
        <p
          className="text-pretty text-muted-foreground text-sm"
          data-testid="pix-automatic-refused"
        >
          {requestErrorMessage(error)}
        </p>
      ) : start.isError ? (
        <RetryAlert
          testId="pix-automatic-error"
          message={`${m.billing_pix_automatic_load_error()} ${requestErrorMessage(error)}`}
          onRetry={() => mutate()}
          disabled={start.isPending}
        />
      ) : (
        <Pending label={m.billing_pix_automatic_loading()}>
          <Skeleton className="h-40 w-full" />
        </Pending>
      )}
    </ResponsiveFormSurface>
  );
}

/** "Pagar e ativar Pix Automático", on the current Bill that can be paid. */
export function PixAutomaticStartButton() {
  const [open, setOpen] = useState(false);
  const start = useStartPixAutomatic();
  return (
    <>
      {/* Outline: Pagar agora is the page's one filled action (DESIGN.md, One Voice). */}
      <Button
        type="button"
        variant="outline"
        className="min-h-11 md:min-h-0"
        onClick={() => {
          start.reset();
          start.mutate();
          setOpen(true);
        }}
      >
        {m.billing_pix_automatic_start()}
      </Button>
      {open ? (
        <PixAutomaticStartDialog start={start} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/** "Desativar" behind one confirm: the open Bill and the next go back to Pix or boleto. */
export function PixAutomaticCancelButton() {
  const [open, setOpen] = useState(false);
  const cancel = useCancelPixAutomatic();
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        // A failure from an earlier try is not this one's.
        if (next) cancel.reset();
        setOpen(next);
      }}
    >
      <AlertDialogTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="min-h-11 md:min-h-0"
          >
            {m.billing_pix_automatic_cancel()}
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {m.billing_pix_automatic_cancel_title()}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {m.billing_pix_automatic_cancel_description()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {cancel.isError ? (
          <p role="alert" className="text-destructive text-sm">
            {`${m.billing_pix_automatic_cancel_error()} ${requestErrorMessage(cancel.error)}`}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={cancel.isPending}>
            {m.billing_pix_automatic_cancel_keep()}
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={cancel.isPending}
            onClick={(event) => {
              // Stay open until the request settles.
              event.preventDefault();
              cancel.mutate(undefined, {
                onSuccess: () => {
                  setOpen(false);
                  toast.success(m.billing_pix_automatic_cancelled());
                },
              });
            }}
          >
            {cancel.isPending ? <Spinner /> : null}
            {m.billing_pix_automatic_cancel_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
