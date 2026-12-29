import { type ReactNode, useEffect, useId, useRef } from 'react';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';

interface FallbackPanelProps {
  title: string;
  description?: string;
  /** Live-region role: `alert` for a failure, `status` for a recoverable wait. */
  role?: 'alert' | 'status';
  /** 2 inside a page that keeps its own title. */
  headingLevel?: 1 | 2;
  children?: ReactNode;
}

/** A calm, centered failure or wait state; focus lands on its heading so it is announced and keyboard users start there. */
export function FallbackPanel({
  title,
  description,
  role,
  headingLevel = 1,
  children,
}: FallbackPanelProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h1';
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  // A panel inside a page that keeps its own title doesn't rename the tab.
  useDocumentTitle({
    name: headingLevel === 1 ? title : null,
    rank: 'state',
  });

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section
      role={role}
      aria-labelledby={headingId}
      className="mx-auto flex w-full max-w-md flex-col items-center gap-4 px-4 py-16 text-center"
    >
      <Heading
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="font-semibold text-2xl tracking-tight outline-none"
      >
        {title}
      </Heading>
      {description ? (
        <p className="text-muted-foreground">{description}</p>
      ) : null}
      {children}
    </section>
  );
}

/** The same panel taking over the whole viewport, for when the app shell itself cannot load. */
export function FullScreenFallback(props: FallbackPanelProps) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background">
      <FallbackPanel {...props} />
    </div>
  );
}
