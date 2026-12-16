import { appConfig, withAllParkedOn } from '@church/app-config';
import { parseInstant } from '@lunalabs/time';
import { describe, expect, it, vi } from 'vitest';
import {
  type CompositionRootDependencies,
  createCompositionRoot,
} from '@/main/di/composition-root';
import { emailTemplates } from '@/main/di/email-templates';
import { serverAuthOptions } from '@/main/di/server-auth';
import { registerControllers } from '@/main/fastify/register-controllers';
import { createFastify } from '@/main/fastify/setup';
import type {
  ChurchBootstrapInvitationEmail,
  VerificationCodeEmail,
} from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type { MinistryInvitationRepository } from '@/modules/core/domain/contracts/infrastructure/ministry-invitation.repository';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';

async function registeredRoutes(
  overrides?: Partial<CompositionRootDependencies>,
): Promise<string[]> {
  const { controllers } = createCompositionRoot(overrides);
  const app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const routes: string[] = [];
  app.addHook('onRoute', (route) => {
    for (const method of [route.method].flat()) {
      routes.push(`${method} ${route.url}`);
    }
  });
  await app.register(
    async (instance) => registerControllers({ app: instance, controllers }),
    { prefix: '/api/v1' },
  );
  await app.ready();
  await app.close();
  return routes;
}

const PARKED_ROUTES = ['GET /api/v1/assign/cycles/:cycleId/audit'];

describe('composition root', () => {
  it('registers at least one route under every controller prefix', async () => {
    const routes = await registeredRoutes();
    const prefixes = [
      'active-church',
      'admin',
      'ministries',
      'redemption',
      'assign',
      'caller-capabilities',
      'prepare',
      'public/churches',
      'volunteer',
    ];
    for (const prefix of prefixes) {
      expect(
        routes.some((route) => route.includes(` /api/v1/${prefix}`)),
        prefix,
      ).toBe(true);
    }
  });

  it('registers every redemption route once, in order', async () => {
    const routes = await registeredRoutes();
    const redemptionRoutes = routes.filter(
      (route) =>
        route.includes(' /api/v1/redemption') && !route.startsWith('HEAD '),
    );
    expect(redemptionRoutes).toEqual([
      'GET /api/v1/redemption/church/:invitationId',
      'POST /api/v1/redemption/church/:invitationId/code',
      'POST /api/v1/redemption/church/:invitationId/redeem',
      'POST /api/v1/redemption/church/:invitationId/decline',
      'GET /api/v1/redemption/church/:invitationId/review',
      'POST /api/v1/redemption/church/:invitationId/accept',
      'GET /api/v1/redemption/ministry/:invitationId',
      'POST /api/v1/redemption/ministry/:invitationId/accept',
      'POST /api/v1/redemption/ministry/:invitationId/decline',
      'GET /api/v1/redemption/transfer/:invitationId/preview',
      'POST /api/v1/redemption/transfer/:invitationId/confirm',
      'GET /api/v1/redemption/church/:invitationId/debug-code',
      'GET /api/v1/redemption/debug-invitation-link',
    ]);
  });

  it('builds thirty-three controllers', () => {
    const { controllers } = createCompositionRoot();
    expect(controllers).toHaveLength(33);
    expect(new Set(controllers.map((c) => c.constructor)).size).toBe(33);
  });

  it('reads the debug code back from an overridden capture email sender', async () => {
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const payload: VerificationCodeEmail = {
      kind: 'invitation.verification-code',
      to: 'invitee@example.com',
      churchName: 'Church',
      churchLogoUrl: null,
      churchAccent: null,
      code: '123456',
      codeLifetime: { minutes: 10 },
    };
    await emailSender.send({
      payload,
      locale: 'en',
    });
    const { controllers } = createCompositionRoot({
      emailSender,
      ministryInvitationRepository: {
        findPublicRedemptionPreview: async () => ({
          email: 'invitee@example.com',
          churchName: 'Church',
          churchLogoUrl: null,
          churchAccent: null,
        }),
      } as unknown as MinistryInvitationRepository,
    });
    const app = await createFastify({
      locale: testLocale,
      errorReporter: testErrorReporter,
    });
    await app.register(
      async (instance) => registerControllers({ app: instance, controllers }),
      { prefix: '/api/v1' },
    );
    await app.ready();
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/redemption/church/${crypto.randomUUID()}/debug-code`,
    });
    await app.close();
    expect(response.json()).toEqual({ code: '123456' });
  });

  it('reads the captured joining link back from an overridden capture email sender', async () => {
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const redemptionUrl = 'https://app.church.test/invitations/church/abc';
    const payload: ChurchBootstrapInvitationEmail = {
      kind: 'invitation.church-bootstrap',
      to: 'invitee@example.com',
      churchName: 'Church',
      churchLogoUrl: null,
      churchAccent: null,
      expiresAt: parseInstant({ value: '2026-08-01T00:00:00.000Z' }),
      churchTimezone: 'UTC',
      redemptionUrl,
    };
    await emailSender.send({
      payload,
      locale: 'en',
    });
    const { controllers } = createCompositionRoot({ emailSender });
    const app = await createFastify({
      locale: testLocale,
      errorReporter: testErrorReporter,
    });
    await app.register(
      async (instance) => registerControllers({ app: instance, controllers }),
      { prefix: '/api/v1' },
    );
    await app.ready();
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/redemption/debug-invitation-link?email=invitee%40example.com',
    });
    await app.close();
    expect(response.json()).toEqual({ redemptionUrl });
  });

  it('mails password resets through an overridden email sender', async () => {
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    createCompositionRoot({ emailSender });
    await serverAuthOptions.sendResetPassword?.({
      user: { email: 'a@example.test' },
      token: 't',
    } as never);
    await vi.waitFor(() =>
      expect(emailSender.sent).toMatchObject([
        { kind: 'auth.password-reset', to: 'a@example.test' },
      ]),
    );
  });

  it('leaves parked routes out by default', async () => {
    const routes = await registeredRoutes();
    for (const parked of PARKED_ROUTES) {
      expect(routes).not.toContain(parked);
    }
  });

  it('registers parked routes when every switch is on', async () => {
    const routes = await registeredRoutes({
      config: withAllParkedOn(appConfig),
    });
    for (const parked of PARKED_ROUTES) {
      expect(routes).toContain(parked);
    }
  });
});
