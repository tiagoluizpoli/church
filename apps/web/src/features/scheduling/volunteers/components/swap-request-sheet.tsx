import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Info } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type {
  RefusalBody,
  SwapRequestSheetProps,
  SwapRequestSheetStep,
} from './swap-request-sheet.types';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import {
  isAssignmentAccessDenied,
  isStaleOwnRequest,
} from '@/shared/utils/http-status';
import { volunteerApi } from '@/utils/api-instances';

/** The server's localized message for a refusal, else the generic one. */
function refusalMessage(error: unknown): string {
  // Somebody else's Assignment reads the same as one that is gone.
  if (isAssignmentAccessDenied(error)) return m.error_not_found();
  const message = isAxiosError(error)
    ? (error.response?.data as RefusalBody | undefined)?.message
    : undefined;
  return typeof message === 'string' ? message : m.swap_send_error();
}

/**
 * "Pedir troca" in two steps: why the Volunteer can't serve (required, at
 * least the minimum once trimmed, seen only by the Ministry's leaders), then a
 * calm confirmation that they stay scheduled until the leader changes it.
 */
export function SwapRequestSheet({
  assignmentId,
  open,
  onOpenChange,
  context,
  leaderName,
}: SwapRequestSheetProps) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<SwapRequestSheetStep>('reason');
  const [reason, setReason] = useState('');
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const sendRef = useRef<HTMLButtonElement>(null);
  const movedRef = useRef(false);
  const { noteMinLength: min, noteMaxLength: max } = appConfig.swapRequest;
  const trimmed = reason.trim();
  const short = trimmed.length < min;
  const mutation = useMutation({
    mutationFn: () =>
      volunteerApi.raiseSwapRequest(assignmentId, { note: trimmed }),
    onSuccess: () => {
      setReason('');
      close(false);
    },
    onError: (error) => {
      // The page is stale: say why, then close; the refetch below shows the real state.
      if (!isStaleOwnRequest(error)) return;
      toast.error(refusalMessage(error));
      close(false);
    },
    // A refusal means the page is stale (Shift started, Assignment gone, already open).
    onSettled: () =>
      Promise.all(
        [['assignment-detail', assignmentId], ['ministry-swap-requests']].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });

  // A step change moves focus with it: to Send on the confirmation, back to the reason on Voltar.
  useEffect(() => {
    if (!movedRef.current) return;
    movedRef.current = false;
    (step === 'confirm' ? sendRef : reasonRef).current?.focus();
  }, [step]);

  function goTo(next: SwapRequestSheetStep) {
    mutation.reset();
    movedRef.current = true;
    setStep(next);
  }

  function close(next: boolean) {
    onOpenChange(next);
    if (!next) setStep('reason');
  }

  const notice = leaderName
    ? m.swap_confirm_notice_leader({ leader: leaderName })
    : m.swap_confirm_notice();
  const refused = mutation.isError && !isStaleOwnRequest(mutation.error);

  return (
    <ResponsiveFormSurface
      open={open}
      onOpenChange={close}
      title={step === 'reason' ? m.swap_sheet_title() : m.swap_confirm_title()}
      description={context}
      footer={
        step === 'reason' ? (
          <>
            <Button variant="outline" size="touch" onClick={() => close(false)}>
              {m.swap_cancel()}
            </Button>
            <Button
              size="touch"
              disabled={short}
              onClick={() => goTo('confirm')}
            >
              {m.swap_continue()}
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="outline"
              size="touch"
              onClick={() => goTo('reason')}
            >
              {m.swap_back()}
            </Button>
            <Button
              ref={sendRef}
              size="touch"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              {mutation.isPending ? (
                <>
                  <Spinner />
                  {m.swap_sending()}
                </>
              ) : (
                m.swap_send()
              )}
            </Button>
          </>
        )
      }
    >
      {step === 'reason' ? (
        // The phone drawer's header ends flush on the body; the dialog spaces it itself.
        <div className="space-y-2 max-md:pt-4">
          <Label htmlFor="swap-reason">{m.swap_reason_label()}</Label>
          <Textarea
            id="swap-reason"
            ref={reasonRef}
            value={reason}
            maxLength={max}
            onChange={(event) => setReason(event.target.value)}
            aria-describedby="swap-reason-hint swap-reason-private"
          />
          <p
            id="swap-reason-hint"
            className="text-muted-foreground text-sm tabular-nums"
          >
            {short
              ? min - trimmed.length === 1
                ? m.swap_reason_left_one({ min })
                : m.swap_reason_left({ min, count: min - trimmed.length })
              : m.swap_reason_count({ count: trimmed.length, max })}
          </p>
          <p id="swap-reason-private" className="text-sm">
            {m.swap_reason_private()}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="radius-surface flex gap-3 border bg-muted/50 p-3 text-sm">
            <Info
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-primary"
            />
            <p>{notice}</p>
          </div>
          <figure className="space-y-1">
            <figcaption className="text-muted-foreground text-sm">
              {m.swap_confirm_reason_label()}
            </figcaption>
            <blockquote className="radius-control whitespace-pre-line break-words border bg-muted/40 px-3 py-2 text-sm">
              {trimmed}
            </blockquote>
          </figure>
          {refused ? (
            <p role="alert" className="text-destructive text-sm">
              {refusalMessage(mutation.error)}
            </p>
          ) : null}
        </div>
      )}
    </ResponsiveFormSurface>
  );
}
