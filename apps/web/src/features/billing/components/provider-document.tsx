import { Download, ExternalLink } from 'lucide-react';
import type {
  ProviderDocumentErrorProps,
  ProviderDocumentProps,
} from './provider-document.types';
import { Button, buttonVariants } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';

/**
 * A link that arrives where its button was takes the focus the button left
 * behind, never one the person has since moved.
 */
const takeLostFocus = (link: HTMLAnchorElement | null) => {
  if (document.activeElement === document.body) link?.focus();
};

/**
 * A document the payment provider keeps (nota fiscal, comprovante). Its link
 * is asked on the click and then tapped: a tab opened after a wait is one a
 * phone's browser may block.
 */
export function ProviderDocument({
  text,
  url,
  fileName,
  isPending,
  onAsk,
  compact = false,
}: ProviderDocumentProps) {
  const actionClass = compact ? '' : 'min-h-11 text-sm md:min-h-0 md:text-xs';
  const size = compact ? 'sm' : 'default';
  if (url) {
    return (
      <a
        ref={takeLostFocus}
        href={url}
        download={fileName}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={text.openName}
        className={buttonVariants({
          variant: 'outline',
          size,
          className: actionClass,
        })}
      >
        <ExternalLink aria-hidden />
        {text.open}
      </a>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      size={size}
      className={actionClass}
      aria-label={text.downloadName}
      disabled={isPending}
      // Keyboard focus stays on it while the link is asked.
      focusableWhenDisabled
      onClick={onAsk}
    >
      {isPending ? <Spinner /> : <Download aria-hidden />}
      {text.download}
    </Button>
  );
}

/** Why the link didn't come; kept apart, as a refusal can take the button away. */
export function ProviderDocumentError({
  error,
  refusal,
  failed,
}: ProviderDocumentErrorProps) {
  if (!error) return null;
  return (
    <p
      role="alert"
      className="max-w-64 whitespace-normal text-pretty text-destructive text-sm"
    >
      {requestErrorCode({ error }) === refusal
        ? requestErrorMessage(error)
        : failed}
    </p>
  );
}
