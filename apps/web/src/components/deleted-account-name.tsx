import { m } from '@church/i18n/messages';
import { cn } from '@/lib/utils';

interface DeletedAccountNameProps {
  className?: string;
}

/**
 * Where a person who deleted their account stood (spec #1545): "Conta
 * excluída", muted and never a link. The place it names still counts.
 */
export function DeletedAccountName({ className }: DeletedAccountNameProps) {
  return (
    <span className={cn('text-muted-foreground', className)}>
      {m.person_deleted_account()}
    </span>
  );
}
