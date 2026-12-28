import { useEffect } from 'react';
import type { UseReportDraftInput } from '@/features/scheduling/hooks/use-report-draft.types';

/** Forms on one page tell it of their drafts, so it asks once for all of them. */
export function useReportDraft({
  hasDraft,
  onDraftChange,
}: UseReportDraftInput): void {
  useEffect(() => {
    onDraftChange(hasDraft);
    return () => onDraftChange(false);
  }, [hasDraft, onDraftChange]);
}
