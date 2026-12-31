import { m } from '@church/i18n/messages';
import { X } from 'lucide-react';
import './person-access.css';
import { Badge } from '@/components/ui/badge';
import type { AccessRoleChipProps } from '@/features/core/people/components/person-access-tab.types';

/** A held Access Role; with `removal`, a split chip whose right half takes it away. */
export function AccessRoleChip({ label, removal }: AccessRoleChipProps) {
  if (!removal) {
    return (
      <Badge variant="secondary" className="access-chip">
        {label}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="access-chip access-chip-split">
      <span>{label}</span>
      <button
        type="button"
        aria-label={removal.name}
        onClick={removal.onRemove}
        className="access-chip-remove"
      >
        {removal.isOwn ? m.person_access_drop() : <X aria-hidden="true" />}
      </button>
    </Badge>
  );
}
