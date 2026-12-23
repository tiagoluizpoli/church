import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod';

export const env = createEnv({
  server: {
    PORT: z.coerce.number().min(1).default(3000),
    DATABASE_URL: z.string().min(1),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    CORS_ORIGIN: z.url(),
    RESEND_API_KEY: z.string().optional(),
    RESEND_FROM_EMAIL: z.string().default('Church <onboarding@resend.dev>'),
    /** Development sender; unset is SMTP. Test is always capture, production
     * always Resend, whatever this says. */
    DEV_EMAIL_SENDER: z.enum(['smtp', 'resend', 'capture']).optional(),
    /** Deployed environment, independent of NODE_ENV: development and staging
     * route email by the database delivery mode; production is Resend. */
    CHURCH_ENVIRONMENT: z
      .enum(['local', 'development', 'staging', 'production'])
      .default('local'),
    /** Who takes payments (spec #1551): off issues nothing. Never inferred
     * from a key; unset is refused in a deployed environment and is the fake
     * locally and in tests (the server's startup selection decides). */
    BILLING_PROVIDER: z.enum(['off', 'fake', 'asaas']).optional(),
    /** Asaas's API key and webhook token; required by `asaas` at startup. */
    ASAAS_API_KEY: z.string().optional(),
    ASAAS_WEBHOOK_TOKEN: z.string().optional(),
    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).default(1025),
    SMTP_SECURE: z.stringbool().default(false),
    SMTP_REQUIRE_TLS: z.stringbool().default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    SMTP_FROM_EMAIL: z.string().default('Church <noreply@church.test>'),
    /** Deployed development/staging Mailpit API, used only by the environment reset. */
    MAILPIT_API_URL: z.url().optional(),
    /** S3-compatible object storage (RustFS): moving host is configuration only. */
    S3_ENDPOINT: z.url({ protocol: /^https?$/ }),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    /** Anonymous base of the bucket's `public/` objects, e.g.
     * `https://storage.lunalabs.com.br/church-production`. */
    STORAGE_PUBLIC_URL: z.url({ protocol: /^https?$/ }),
    /** Where the server reads the web's built `index.html` for the Public
     * Church Profile head; the web's alias on the deployed Compose network. */
    WEB_INTERNAL_URL: z.url().default('http://church-web:8080'),
    /** Reverse proxies in front of the server whose X-Forwarded-For hop is
     * trusted for `request.ip` (Dokploy's proxy → Caddy deployed: 2). */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
    OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(1000).default(5000),
    OUTBOX_DRAIN_BATCH_SIZE: z.coerce.number().int().min(1).default(10),
    /** How often Cycles whose last day is over are marked Past. Cycles end at
     * a Church's midnight; a minute late is close enough. */
    ELAPSED_CYCLE_POLL_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .default(60_000),
    /** The undo window's length (UI: Desfazer), set by the Platform Operator
     * per environment; a restart applies it. Digits only: "2.5", "1e1" or
     * " 10" fail startup instead of being coerced. */
    UNDO_WINDOW_SECONDS: z
      .string()
      .regex(/^[1-9]\d*$/, 'a positive whole number of seconds')
      .transform(Number)
      .default(10),
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    /** Non-production only, regardless of this flag — gates every debug-only
     * HTTP route (e.g. redemption's verification-code readback for E2E), so
     * a future public non-production environment (staging, ...) stays shut
     * by default instead of inheriting every debug route via NODE_ENV alone. */
    ENABLE_DEBUG_ENDPOINTS: z.stringbool().default(false),
    /** Source revision baked into a deployed image and reported by readiness;
     * local and test runs have none. */
    APP_REVISION: z.string().min(1).default('unversioned'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
      .default('info'),
    /** OTLP/HTTP collector base URL; unset turns trace export off. */
    OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
    /** Share of new traces kept; an incoming traceparent's decision wins. */
    TRACE_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(1),
    /** Error tracker (GlitchTip) DSN; unset keeps error reporting off. */
    SENTRY_DSN: z.url().optional(),
    /** Turns error reporting off even with a DSN set. */
    ERROR_REPORTING_ENABLED: z.stringbool().default(true),
  },
  runtimeEnv: process.env,
  emptyStringAsUndefined: true,
});
