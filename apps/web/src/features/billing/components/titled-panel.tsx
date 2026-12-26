import { useId } from 'react';
import type { TitledPanelProps } from './bills.types';

/** A panel still loading or failed: its frame and heading stay. */
export function TitledPanel({ title, children }: TitledPanelProps) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="surface-panel space-y-4 p-4">
      <h2 id={titleId} className="font-semibold text-lg">
        {title}
      </h2>
      {children}
    </section>
  );
}
