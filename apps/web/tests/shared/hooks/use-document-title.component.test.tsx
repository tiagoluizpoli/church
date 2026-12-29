import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FallbackPanel } from '@/shared/components/full-screen-fallback';
import { DocumentTitle } from '@/shared/hooks/use-document-title';

afterEach(() => {
  document.title = '';
});

describe('useDocumentTitle', () => {
  it("leaves the server's title until there is a name", () => {
    document.title = 'Igreja Semente | Church';
    render(<DocumentTitle name={null} />);

    expect(document.title).toBe('Igreja Semente | Church');
  });

  it('never keeps the name of the page before', () => {
    const { rerender } = render(<DocumentTitle name="Marina Alves" />);
    expect(document.title).toBe('Marina Alves | Church');

    rerender(null);

    expect(document.title).toBe('Church');
  });

  it('lets the shell win over a page, and an error over the shell', () => {
    const tree = (failed: boolean) => (
      <>
        <DocumentTitle name="Pessoas" rank="shell" />
        <DocumentTitle name="Convite" />
        {failed ? <FallbackPanel title="Sem acesso" /> : null}
      </>
    );
    const { rerender } = render(tree(false));
    expect(document.title).toBe('Pessoas | Church');

    rerender(tree(true));
    expect(document.title).toBe('Sem acesso | Church');

    rerender(tree(false));
    expect(document.title).toBe('Pessoas | Church');
  });

  it('is not renamed by a panel inside a page with its own title', () => {
    render(
      <>
        <DocumentTitle name="Início" rank="shell" />
        <FallbackPanel title="Escala desligada" headingLevel={2} />
      </>,
    );

    expect(document.title).toBe('Início | Church');
  });
});
