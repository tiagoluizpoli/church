import { m } from '@church/i18n/messages';
import type { TermsPageProps } from './terms-page.types';
import { DocumentTitle } from '@/shared/hooks/use-document-title';

/**
 * Each Terms of Use version's text, one per version the platform announced
 * (spec #1550). The provisional one says so and only lists its topics.
 */
const TERMS_VERSIONS: Record<string, () => string[]> = {
  '1': () => [
    m.terms_v1_billing_dates(),
    m.terms_v1_next_bill(),
    m.terms_v1_trial(),
    m.terms_v1_late_payment(),
    m.terms_v1_no_refunds(),
    m.terms_v1_retention(),
  ],
};

/** The public Terms of Use page of one version: plain text, no sign-in. */
export function TermsPage({ version }: TermsPageProps) {
  const topics = TERMS_VERSIONS[version]?.();
  return (
    <div className="min-h-svh bg-background">
      <main className="mx-auto flex max-w-prose flex-col gap-6 px-4 py-12 sm:px-6">
        <header className="space-y-1">
          <DocumentTitle
            name={topics ? m.terms_title() : m.terms_not_found_title()}
          />
          <h1 className="text-balance font-semibold text-2xl tracking-tight">
            {topics ? m.terms_title() : m.terms_not_found_title()}
          </h1>
          {topics ? (
            <p className="text-muted-foreground">
              {m.terms_version({ version })}
            </p>
          ) : null}
        </header>
        {topics ? (
          <section className="space-y-3">
            <h2 className="font-semibold text-lg">{m.terms_provisional()}</h2>
            <p className="text-pretty">{m.terms_v1_intro()}</p>
            <ul className="list-disc space-y-2 text-pretty ps-5">
              {topics.map((topic) => (
                <li key={topic}>{topic}</li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="text-muted-foreground">
            {m.terms_not_found_description()}
          </p>
        )}
      </main>
    </div>
  );
}
