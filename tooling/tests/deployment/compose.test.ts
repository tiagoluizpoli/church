import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { ROOT } from '../env/ci-workflow';

/**
 * #924: the deployed server only learns its observability settings from the
 * Dokploy env through compose; each one is optional (unset keeps it off).
 */

interface ComposeService {
  environment?: Record<string, string>;
  labels?: Record<string, string>;
}

interface Compose {
  services: Record<string, ComposeService>;
}

const compose = Bun.YAML.parse(
  readFileSync(resolve(ROOT, 'deployment/compose.yml'), 'utf8'),
) as Compose;

describe('deployment compose', () => {
  it.each([
    'LOG_LEVEL',
    'OTEL_EXPORTER_OTLP_ENDPOINT',
    'TRACE_SAMPLE_RATE',
    'SENTRY_DSN',
    'ERROR_REPORTING_ENABLED',
    // #1440: the undo window's length, set per environment in Dokploy.
    'UNDO_WINDOW_SECONDS',
    // #1788: Asaas's secrets, read only with BILLING_PROVIDER=asaas.
    'ASAAS_API_KEY',
    'ASAAS_WEBHOOK_TOKEN',
  ])('passes the optional %s through to the server', (name) => {
    expect(compose.services.server?.environment?.[name]).toBe(`\${${name}:-}`);
  });

  // #1785: every deployed environment names its payment provider, or Compose stops.
  it('requires BILLING_PROVIDER for the server', () => {
    expect(compose.services.server?.environment?.BILLING_PROVIDER).toBe(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a compose interpolation, not a template
      '${BILLING_PROVIDER:?BILLING_PROVIDER must be off, fake or asaas}',
    );
  });

  // #920: the log shipper ships only labelled containers, tagged by environment.
  it('labels only migrate and server for log shipping', () => {
    const labelled = Object.entries(compose.services)
      .filter(([, service]) => service.labels?.['church.environment'])
      .map(([name]) => name);
    expect(labelled).toEqual(['migrate', 'server']);
    // The same required interpolation as the server's own CHURCH_ENVIRONMENT.
    expect(compose.services.server?.labels?.['church.environment']).toBe(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a compose interpolation, not a template
      '${CHURCH_ENVIRONMENT:?CHURCH_ENVIRONMENT must be development, staging or production}',
    );
  });
});

// #1567: modules has no Mailpit of its own; it sends into development's.
describe('shared Mailpit overlay', () => {
  const overlay = Bun.YAML.parse(
    readFileSync(
      resolve(ROOT, 'deployment/compose.shared-mailpit.yml'),
      'utf8',
    ),
  ) as Compose;
  // biome-ignore lint/suspicious/noTemplateCurlyInString: a compose interpolation, not a template
  const ADDRESS = '${MAILPIT_TAILSCALE_IP:?MAILPIT_TAILSCALE_IP is required}';

  it("points the server at development's Mailpit on its Tailscale address", () => {
    expect(overlay.services.server?.environment).toMatchObject({
      SMTP_HOST: ADDRESS,
      SMTP_PORT: '1025',
      MAILPIT_API_URL: `http://${ADDRESS}:8025`,
    });
  });

  it('adds no Mailpit service of its own', () => {
    expect(Object.keys(overlay.services)).toEqual(['server']);
  });
});
