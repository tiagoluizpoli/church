import multipart from '@fastify/multipart';
import { ChurchAddressesRefused } from '../../domain/church-address';
import { LOGO_MAX_BYTES } from '../../domain/church-logo';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IChurchSettingsManager } from '../../domain/contracts/application/church-settings-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import {
  LogoTooLargeError,
  LogoUnsupportedTypeError,
} from '../../domain/errors/church-logo';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import { createRoutePermissionHook } from '../auth/permission-access';
import {
  type ChurchSettingsValidationIssue,
  churchAddressUsageBodySchema,
  churchAddressUsageResponseSchema,
  churchSettingsNotFoundError,
  churchSettingsNotFoundErrorResponseSchema,
  churchSettingsResponseSchema,
  churchSettingsValidationError,
  churchSettingsValidationErrorResponseSchema,
  restoreChurchLogoBodySchema,
  saveRefusalFieldErrors,
  slugAvailabilityQuerySchema,
  slugAvailabilityResponseSchema,
  toChurchSettingsFieldErrors,
  updateChurchSettingsBodySchema,
  uploadChurchLogoBodySchema,
} from '../dtos/church-settings.dto';
import type { ChurchSettingsControllerDependencies } from './church-settings-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';

/** The Active Church's Church Settings, ChurchAdmin only. */
export class ChurchSettingsController implements FastifyController {
  readonly prefix = '/church-settings';

  private readonly churchSettingsManager: IChurchSettingsManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;

  constructor({
    churchSettingsManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: ChurchSettingsControllerDependencies) {
    this.churchSettingsManager = churchSettingsManager;
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    app.register(multipart, {
      limits: { fileSize: LOGO_MAX_BYTES, files: 1 },
    });

    registerActiveChurchPreValidation({
      app,
      resolver: this.activeChurchResolver,
      sessionGateway: this.sessionGateway,
    });

    app.addHook(
      'preValidation',
      createRoutePermissionHook({ authorityGuard: this.authorityGuard }),
    );

    app.get(
      '',
      {
        config: { permission: 'core:church-settings.view' },
        schema: {
          tags: ['church-settings'],
          operationId: 'getChurchSettings',
          summary: 'Get the Active Church settings',
          description:
            'The Church Settings of the Active Church (name, slug, website, accent colour, addresses) and the public origin the `…/slug` address is shown under. Empty optional fields are null. ChurchAdmin only.',
          response: {
            200: churchSettingsResponseSchema,
            ...authErrorResponses,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const settings = await this.churchSettingsManager.getChurchSettings({
          churchId: request.churchId,
        });
        return reply.send(settings);
      },
    );

    app.get(
      '/slug-availability',
      {
        config: { permission: 'core:church-settings.view' },
        schema: {
          tags: ['church-settings'],
          operationId: 'getChurchSlugAvailability',
          summary: 'Check a Church Slug for the Active Church',
          description:
            "Whether a Church Slug is free, taken, reserved, or held in the Active Church's own slug history (it may take it back). Never says which Church holds a taken slug. ChurchAdmin only.",
          querystring: slugAvailabilityQuerySchema,
          response: {
            200: slugAvailabilityResponseSchema,
            ...authErrorResponses,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const status = await this.churchSettingsManager.getSlugAvailability({
          churchId: request.churchId,
          slug: request.query.slug,
        });
        return reply.send({ status });
      },
    );

    app.post(
      '/addresses/usage',
      {
        config: { permission: 'core:church-settings.view' },
        schema: {
          tags: ['church-settings'],
          operationId: 'getChurchAddressUsage',
          summary: 'Where Church Addresses are used',
          description:
            "A read: the Event Templates and the Events with a time block not yet started that place any of the addresses, each once (started blocks keep their place); shown before deleting an address so a replacement can be chosen. Answers 404 when any address is not the Church's. ChurchAdmin only.",
          body: churchAddressUsageBodySchema,
          response: {
            200: churchAddressUsageResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const usage = await this.churchSettingsManager.getAddressUsage({
          churchId: request.churchId,
          addressIds: request.body.addressIds,
        });
        return reply.send(usage);
      },
    );

    app.put(
      '',
      {
        attachValidation: true,
        config: { permission: 'core:church-settings.change' },
        schema: {
          tags: ['church-settings'],
          operationId: 'updateChurchSettings',
          summary: 'Save the Active Church settings',
          description:
            'Saves the whole set of Church Settings in one transaction, last write wins; the slug changes only when one is sent (its old value moves to the slug history). A refused save changes nothing and answers 422 with one entry per refused field (list rows addressed by index); it answers 404, with the same entries, when an address it names is not the Church’s. ChurchAdmin only.',
          body: updateChurchSettingsBodySchema,
          response: {
            200: churchSettingsResponseSchema,
            ...authErrorResponses,
            404: churchSettingsNotFoundErrorResponseSchema,
            409: errorResponseSchema,
            422: churchSettingsValidationErrorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { locale } = request;
        if (request.validationError) {
          const fieldErrors = toChurchSettingsFieldErrors({
            issues: request.validationError
              .validation as ChurchSettingsValidationIssue[],
            locale,
          });
          return reply
            .code(422)
            .send(churchSettingsValidationError({ fieldErrors, locale }));
        }
        try {
          const settings =
            await this.churchSettingsManager.updateChurchSettings({
              churchId: request.churchId,
              changes: request.body,
            });
          return reply.send(settings);
        } catch (error) {
          const fieldErrors = saveRefusalFieldErrors({ error, locale });
          if (!fieldErrors) throw error;
          if (
            error instanceof ChurchAddressesRefused &&
            error.refusals.some(({ missing }) => missing)
          ) {
            return reply
              .code(404)
              .send(churchSettingsNotFoundError({ fieldErrors, locale }));
          }
          return reply
            .code(422)
            .send(churchSettingsValidationError({ fieldErrors, locale }));
        }
      },
    );
    const logoResponses = {
      200: churchSettingsResponseSchema,
      ...authErrorResponses,
      409: errorResponseSchema,
    };

    app.put(
      '/logo',
      {
        // The body schema documents the form; the handler reads the multipart stream itself.
        attachValidation: true,
        config: { permission: 'core:church-settings.change' },
        schema: {
          tags: ['church-settings'],
          operationId: 'uploadChurchLogo',
          summary: 'Upload the Active Church logo',
          description:
            'Applies at once, outside the settings save. PNG, JPEG or WebP by content, at most 5 MB, longest side at least 128 px, from square to 4:3 landscape; stored as one PNG of at most 512 px under a content-hashed key. Earlier logos stay stored. ChurchAdmin only.',
          consumes: ['multipart/form-data'],
          body: uploadChurchLogoBodySchema,
          response: {
            ...logoResponses,
            413: errorResponseSchema,
            415: errorResponseSchema,
            422: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const file = await request.file().catch(() => undefined);
        if (!file) throw new LogoUnsupportedTypeError();
        const bytes = await file.toBuffer().catch((error: unknown) => {
          if (error instanceof app.multipartErrors.RequestFileTooLargeError) {
            throw new LogoTooLargeError();
          }
          throw error;
        });
        const settings = await this.churchSettingsManager.uploadLogo({
          churchId: request.churchId,
          bytes,
        });
        return reply.send(settings);
      },
    );

    app.delete(
      '/logo',
      {
        config: { permission: 'core:church-settings.change' },
        schema: {
          tags: ['church-settings'],
          operationId: 'removeChurchLogo',
          summary: 'Remove the Active Church logo',
          description:
            'Drops the logo reference at once; the stored image stays, so older emails keep rendering. ChurchAdmin only.',
          response: logoResponses,
        },
      },
      async (request, reply) => {
        const settings = await this.churchSettingsManager.removeLogo({
          churchId: request.churchId,
        });
        return reply.send(settings);
      },
    );

    app.put(
      '/logo/restore',
      {
        config: { permission: 'core:church-settings.change' },
        schema: {
          tags: ['church-settings'],
          operationId: 'restoreChurchLogo',
          summary: 'Re-apply an earlier logo of the Active Church',
          description:
            'Undo for a removal: points the Church back at one of its own earlier logo keys. ChurchAdmin only.',
          body: restoreChurchLogoBodySchema,
          response: { ...logoResponses, 422: errorResponseSchema },
        },
      },
      async (request, reply) => {
        const { key } = request.body;
        const settings = await this.churchSettingsManager.restoreLogo({
          churchId: request.churchId,
          key,
        });
        return reply.send(settings);
      },
    );
  }
}
