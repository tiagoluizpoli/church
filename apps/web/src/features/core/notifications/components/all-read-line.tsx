import { Link } from '@tanstack/react-router';
import { CircleCheck } from 'lucide-react';
import type { AllReadLineProps } from '@/features/core/notifications/components/all-read-line.types';

/** "Tudo lido · Ver todas" in the bell, "Nada novo · Ver notificações" on Home. */
export function AllReadLine({ text, linkText, onLeave }: AllReadLineProps) {
  return (
    <p className="flex min-h-11 items-center justify-center gap-2 text-muted-foreground text-sm">
      <CircleCheck aria-hidden className="size-4" />
      {text} ·
      <Link
        to="/app/notifications"
        onClick={onLeave}
        className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
      >
        {linkText}
      </Link>
    </p>
  );
}
