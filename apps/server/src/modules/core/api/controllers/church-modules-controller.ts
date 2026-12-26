import { m } from '@church/i18n/messages';
import { z } from 'zod';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IChurchModuleManager } from '../../domain/contracts/application/church-module-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import { createRoutePermissionHook } from '../auth/permission-access';
import {
  churchModuleParamsSchema,
  churchModulesResponseSchema,
  updateChurchModulesBodySchema,
} from '../dtos/church-modules.dto';
import { requestCaller } from '../utils/request-caller';
import type { ChurchModulesControllerDependencies } from './church-modules-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/** Which Modules the Active Church has on: the Owner and Admins only. */
export class ChurchModulesController implements FastifyController {
  readonly prefix = '/church-settings/modules';

  private readonly churchModuleManager: IChurchModuleManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;

  constructor({
    churchModuleManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: ChurchModulesControllerDependencies) {
    this.churchModuleManager = churchModuleManager;
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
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
        config: { permission: 'core:modules.view' },
        schema: {
          tags: ['church-settings'],
          operationId: 'getChurchModules',
          summary: "Get the Active Church's Modules",
          description:
            "Each Module the Active Church can turn on or off: whether it is on, whether it is locked (read-only) or a Lock waits, the turn-off that waits for a running time block, if any, with its kind (`requested` by a person or `automatic`) and the latest time it applies, its list price per month for the Church's Member Range, null with no price in effect, and how long its data is kept while it is off: the period in months, the deletion day the Owner was told once the first warning reached them, and the day the data was deleted in this time off. With them, the Church's member count and Member Range, the Open Cycles that haven't ended in the Church's own day, and the Terms of Use in effect: their version, whether the Church accepted them, whether the caller may (only the Owner) and the next version announced, if any. Only the Owner and Admins.",
          response: {
            200: churchModulesResponseSchema,
            ...authErrorResponses,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { churchId, userId: actorId } = requestCaller({ request });
        const view = await this.churchModuleManager.getModules({
          churchId,
          actorId,
        });
        return reply.send(view);
      },
    );

    app.patch(
      '',
      {
        config: { permission: 'core:modules.change' },
        schema: {
          tags: ['church-settings'],
          operationId: 'updateChurchModules',
          summary: 'Turn Modules on or off in the Active Church',
          description:
            "Applies every change or none, and answers as the read does. A turn-off applies at once unless a time block of the Church is running: then it waits until none is, or until its latest time, whichever comes first. Asking for what already is changes nothing, and asking for `on` doesn't cancel a turn-off that waits. A Module that doesn't exist or is always on is refused as not switchable, turning on a paid Module before the Terms of Use in effect are accepted is refused as `TERMS_NOT_ACCEPTED`, and turning on a Module with no price in effect for the Church's Member Range is refused as `MODULE_PRICE_MISSING`. A change that this month's Bill must be issued before, and can't be for a price missing on its 1st, is refused as `BILL_PRICE_MISSING`, and nothing changes. While a Bill of the Church is overdue, turning any Module on is refused, and turning one off still applies: as `BILL_OVERDUE` to a caller who may see the Church's billing (the Owner and Finance), and as `MODULE_TURN_ON_BLOCKED`, with no word about money, to the others. `acceptedTermsVersion` accepts the Terms with the changes, all or none, and only from the Owner: anyone else's is ignored, as is a version not in effect. Only the Owner and Admins.",
          body: updateChurchModulesBodySchema,
          response: {
            200: churchModulesResponseSchema,
            ...authErrorResponses,
            409: errorResponseSchema,
            422: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { churchId, userId: actorId } = requestCaller({ request });
        const outcome = await this.churchModuleManager.update({
          churchId,
          actorId,
          changes: request.body.changes,
          acceptedTermsVersion: request.body.acceptedTermsVersion,
          logError: (message) => request.log.error(message),
        });
        if (outcome.kind === 'forbidden') {
          throw new RefusalError({ code: 'FORBIDDEN' });
        }
        if (outcome.kind === 'not-switchable') {
          throw new RefusalError({ code: 'MODULE_NOT_SWITCHABLE' });
        }
        if (outcome.kind === 'refused' || outcome.kind === 'bill-not-issued') {
          throw new RefusalError({ code: outcome.reason });
        }
        return reply.send(outcome.view);
      },
    );

    app.delete(
      '/:module/turn-off',
      {
        config: { permission: 'core:modules.change' },
        schema: {
          tags: ['church-settings'],
          operationId: 'cancelModuleTurnOff',
          summary: 'Cancel the turn-off of a Module',
          description:
            "Cancels a turn-off that waits for a running time block, at any moment before it applies: the Module stays on. With nothing waiting it is refused as not pending, and it never turns a Module on. An automatic turn-off is never cancelled here: it is refused as `MODULE_TURN_OFF_AUTOMATIC`, and only a caller who may see the Church's billing is told why. A turn-off asked for the month's end is refused the same way once that moment has come while the Module is locked, or its Lock waits: it can be cancelled again once the Bill is paid. A Module that doesn't exist or is always on is refused as not switchable. When this month's Bill can't be issued first, for a price missing on its 1st, it is refused as `BILL_PRICE_MISSING` and the turn-off still waits. Only the Owner and Admins.",
          params: churchModuleParamsSchema,
          response: {
            204: z.null(),
            ...authErrorResponses,
            409: errorResponseSchema,
            422: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { churchId, userId: actorId } = requestCaller({ request });
        const { module } = request.params;
        const outcome = await this.churchModuleManager.cancelTurnOff({
          churchId,
          actorId,
          module,
        });
        if (outcome.kind === 'forbidden') {
          throw new RefusalError({ code: 'FORBIDDEN' });
        }
        if (outcome.kind === 'not-switchable') {
          throw new RefusalError({ code: 'MODULE_NOT_SWITCHABLE' });
        }
        if (outcome.kind === 'not-pending') {
          throw new RefusalError({ code: 'MODULE_TURN_OFF_NOT_PENDING' });
        }
        if (outcome.kind === 'automatic') {
          throw new RefusalError({
            code: 'MODULE_TURN_OFF_AUTOMATIC',
            // Only one who may see the Church's billing is told why.
            ...(outcome.maySeeBilling && {
              sentence: m.error_module_turn_off_automatic_billing,
            }),
          });
        }
        if (outcome.kind === 'held-by-lock') {
          // Its own words: it isn't automatic, and paying doesn't cancel it.
          throw new RefusalError({
            code: 'MODULE_TURN_OFF_AUTOMATIC',
            sentence: outcome.maySeeBilling
              ? m.error_module_turn_off_held_billing
              : m.error_module_turn_off_held,
          });
        }
        if (outcome.kind === 'bill-not-issued') {
          throw new RefusalError({ code: outcome.reason });
        }
        return reply.status(204).send(null);
      },
    );
  }
}
