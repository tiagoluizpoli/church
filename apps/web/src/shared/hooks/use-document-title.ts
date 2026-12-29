import { appConfig } from '@church/app-config';
import { useEffect } from 'react';
import type {
  DocumentTitleClaim,
  UseDocumentTitleInput,
} from './use-document-title.types';

// The strongest claim names the tab, the latest one among equals. Children run
// their effects before the shell does, so order alone can't decide.
const RANK = { page: 0, shell: 1, state: 2 } as const;
const claims: DocumentTitleClaim[] = [];

function applyTitle(): void {
  const [first, ...rest] = claims;
  const winner = first
    ? rest.reduce(
        (best, claim) => (RANK[claim.rank] >= RANK[best.rank] ? claim : best),
        first,
      )
    : undefined;
  document.title = winner?.name
    ? `${winner.name} | ${appConfig.appName}`
    : appConfig.appName;
}

/**
 * Names the browser tab "name | app". A page that names none shows the app's
 * name alone, never the one of the page before. `name: null` claims nothing,
 * so the title the server put in the HTML stays until there is a name.
 */
export function useDocumentTitle({
  name,
  rank = 'page',
}: UseDocumentTitleInput): void {
  useEffect(() => {
    if (name === null) return;
    const claim: DocumentTitleClaim = { name, rank };
    claims.push(claim);
    applyTitle();
    return () => {
      claims.splice(claims.indexOf(claim), 1);
      applyTitle();
    };
  }, [name, rank]);
}

/** The hook for one branch of a page's markup. */
export function DocumentTitle(props: UseDocumentTitleInput): null {
  useDocumentTitle(props);
  return null;
}
