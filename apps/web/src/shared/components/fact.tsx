import type { ReactNode } from 'react';

interface FactProps {
  term: string;
  children: ReactNode;
}

/** One term and what it is, inside a `<dl>`. */
export function Fact({ term, children }: FactProps) {
  return (
    <div className="space-y-0.5">
      <dt className="text-muted-foreground text-sm">{term}</dt>
      <dd className="text-pretty text-sm tabular-nums">{children}</dd>
    </div>
  );
}
