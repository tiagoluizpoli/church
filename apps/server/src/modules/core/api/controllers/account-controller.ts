import type { AppConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import type { IAccountDeletionManager } from '../../domain/contracts/application/account-deletion-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { requireRedeemer } from '../auth/require-redeemer';
import {
  accountDeletionConflictResponseSchema,
  accountDeletionMapper,
  accountDeletionResponseSchema,
  deleteAccountBodySchema,
  deleteAccountOutcomeResponseSchema,
} from '../dtos/account-deletion.dto';
import {
  rateLimitedResponseSchema,
  unauthorizedResponseSchema,
} from '../dtos/redemption.dto';
import type { AccountControllerDependencies } from './account-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { serviceUnavailableResponseSchema } from '@/shared/api/dtos/service-unavailable.dto';
import { assertNotRateLimited } from '@/shared/api/utils/rate-limit';
import { refuse } from '@/shared/api/utils/refuse';

/**
 * The caller's own account, outside any Church (spec #1545, section 10): a
 * session and no Church permission.
 */
export class AccountController implements FastifyController {
  readonly prefix = '/account';
  private readonly accountDeletionManager: IAccountDeletionManager;
  private readonly sessionGateway: SessionGateway;
  private readonly rateLimit: AppConfig['volunteerTransferRateLimit'];

  constructor({
    accountDeletionManager,
    sessionGateway,
    config,
  }: AccountControllerDependencies) {
    this.accountDeletionManager = accountDeletionManager;
    this.sessionGateway = sessionGateway;
    this.rateLimit = config.volunteerTransferRateLimit;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    app.get(
      '/deletion',
      {
        schema: {
          tags: ['account'],
          operationId: 'getAccountDeletion',
          summary: 'Read what deleting my account does',
          description:
            "What deleting the caller's account would do in each of their Churches, and what stops it now: a Church they own, the Platform Operator's account, or a Module's refusal.",
          response: {
            200: accountDeletionResponseSchema,
            401: unauthorizedResponseSchema,
            503: serviceUnavailableResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const caller = await requireRedeemer({
          sessionGateway: this.sessionGateway,
          request,
        });
        const consequences = await this.accountDeletionManager.describe({
          userId: caller.userId,
        });
        return reply.send(
          accountDeletionMapper.consequencesToResponse(consequences),
        );
      },
    );

    app.post(
      '/deletion',
      {
        schema: {
          tags: ['account'],
          operationId: 'deleteAccount',
          summary: 'Delete my account',
          description:
            "Deletes the caller's account after checking their password. Refused, naming the Churches, while they own one.",
          body: deleteAccountBodySchema,
          response: {
            200: deleteAccountOutcomeResponseSchema,
            401: unauthorizedResponseSchema,
            409: accountDeletionConflictResponseSchema,
            429: rateLimitedResponseSchema,
            503: serviceUnavailableResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const caller = await requireRedeemer({
          sessionGateway: this.sessionGateway,
          request,
        });
        // Per person, as Volunteer Transfer's, so one person's guesses never block another's.
        assertNotRateLimited({
          bucket: 'account-deletion',
          key: caller.userId,
          limit: this.rateLimit,
        });
        const outcome = await this.accountDeletionManager.deleteAccount({
          userId: caller.userId,
          password: request.body.password,
        });
        // Another of their sessions deleted the account first: signed out, as any gone User.
        if (outcome.kind === 'gone') {
          return refuse({ reply, request, code: 'UNAUTHORIZED' });
        }
        if (outcome.kind === 'try-again') {
          return refuse({ reply, request, code: 'ACCOUNT_DELETION_TRY_AGAIN' });
        }
        if (outcome.kind === 'refused') {
          return reply.status(409).send({
            error: 'ACCOUNT_DELETION_REFUSED',
            message: m.error_account_deletion_refused(
              {},
              { locale: request.locale },
            ),
            refusals: outcome.refusals.map(accountDeletionMapper.refusal),
          });
        }
        return reply.send(outcome);
      },
    );
  }
}
