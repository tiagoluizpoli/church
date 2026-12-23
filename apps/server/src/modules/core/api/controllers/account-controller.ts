import type { AppConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import multipart from '@fastify/multipart';
import { ACCOUNT_PHOTO_MAX_BYTES } from '../../domain/account-photo';
import type { IAccountDeletionManager } from '../../domain/contracts/application/account-deletion-manager';
import type { IAccountPhotoManager } from '../../domain/contracts/application/account-photo-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import {
  AccountPhotoTooLargeError,
  AccountPhotoUnsupportedTypeError,
} from '../../domain/errors/account-photo';
import { requireRedeemer } from '../auth/require-redeemer';
import {
  accountDeletionConflictResponseSchema,
  accountDeletionMapper,
  accountDeletionResponseSchema,
  deleteAccountBodySchema,
  deleteAccountOutcomeResponseSchema,
} from '../dtos/account-deletion.dto';
import {
  accountPhotoResponseSchema,
  uploadAccountPhotoBodySchema,
} from '../dtos/account-photo.dto';
import {
  rateLimitedResponseSchema,
  unauthorizedResponseSchema,
} from '../dtos/redemption.dto';
import type { AccountControllerDependencies } from './account-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { errorResponseSchema } from '@/shared/api/dtos/error-response.dto';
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
  private readonly accountPhotoManager: IAccountPhotoManager;
  private readonly sessionGateway: SessionGateway;
  private readonly rateLimit: AppConfig['volunteerTransferRateLimit'];
  private readonly photoUploadLimit: AppConfig['accountPhotoUploadRateLimit'];

  constructor({
    accountDeletionManager,
    accountPhotoManager,
    sessionGateway,
    config,
  }: AccountControllerDependencies) {
    this.accountDeletionManager = accountDeletionManager;
    this.accountPhotoManager = accountPhotoManager;
    this.sessionGateway = sessionGateway;
    this.rateLimit = config.volunteerTransferRateLimit;
    this.photoUploadLimit = config.accountPhotoUploadRateLimit;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    // Past 5 MB the stream stops being read: the photo is refused, never held whole.
    // One part, no text fields: nothing besides the photo is buffered.
    app.register(multipart, {
      limits: {
        fileSize: ACCOUNT_PHOTO_MAX_BYTES,
        files: 1,
        fields: 0,
        parts: 1,
      },
    });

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
    app.get(
      '/photo',
      {
        schema: {
          tags: ['account'],
          operationId: 'getAccountPhoto',
          summary: 'Read my Account photo',
          description:
            "The caller's own Account photo by its address, or null without one. Its address is public and can't be guessed (spec #1773, P1).",
          response: {
            200: accountPhotoResponseSchema,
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
        const photo = await this.accountPhotoManager.read({
          userId: caller.userId,
        });
        return reply.send(photo);
      },
    );

    app.put(
      '/photo',
      {
        // The body schema documents the form; the handler reads the multipart stream itself.
        attachValidation: true,
        schema: {
          tags: ['account'],
          operationId: 'uploadAccountPhoto',
          summary: 'Set my Account photo',
          description:
            "Replaces the caller's own Account photo, in every Church. PNG, JPEG or WebP by content, at most 5 MB, square, longest side at least 128 px; stored as one WebP of at most 256 px without metadata, and the previous file is deleted. At most 10 an hour.",
          consumes: ['multipart/form-data'],
          body: uploadAccountPhotoBodySchema,
          response: {
            200: accountPhotoResponseSchema,
            401: unauthorizedResponseSchema,
            413: errorResponseSchema,
            415: errorResponseSchema,
            422: errorResponseSchema,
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
        // Before the file is read: resizing is the work the limit keeps bounded.
        assertNotRateLimited({
          bucket: 'account-photo-upload',
          key: caller.userId,
          limit: this.photoUploadLimit,
        });
        const file = await request.file().catch(() => undefined);
        if (file?.fieldname !== 'file') {
          throw new AccountPhotoUnsupportedTypeError();
        }
        const bytes = await file.toBuffer().catch((error: unknown) => {
          if (error instanceof app.multipartErrors.RequestFileTooLargeError) {
            throw new AccountPhotoTooLargeError();
          }
          throw error;
        });
        const outcome = await this.accountPhotoManager.upload({
          userId: caller.userId,
          bytes,
        });
        // The account was deleted while the file was read: signed out, as any gone User.
        if (outcome.kind === 'gone') {
          return refuse({ reply, request, code: 'UNAUTHORIZED' });
        }
        return reply.send({ photoUrl: outcome.photoUrl });
      },
    );

    app.delete(
      '/photo',
      {
        schema: {
          tags: ['account'],
          operationId: 'removeAccountPhoto',
          summary: 'Remove my Account photo',
          description:
            "Takes the caller's own Account photo away and deletes its file; their initials show again. Never limited.",
          response: {
            200: accountPhotoResponseSchema,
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
        const outcome = await this.accountPhotoManager.remove({
          userId: caller.userId,
        });
        if (outcome.kind === 'gone') {
          return refuse({ reply, request, code: 'UNAUTHORIZED' });
        }
        return reply.send({ photoUrl: outcome.photoUrl });
      },
    );
  }
}
