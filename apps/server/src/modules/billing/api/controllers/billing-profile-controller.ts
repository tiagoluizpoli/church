import {
  billingProfileResponseSchema,
  saveBillingProfileBodySchema,
} from '../dtos/billing-profile.dto';
import type {
  BillingProfileControllerDependencies,
  ResponseOfInput,
} from './billing-profile-controller.types';
import type { IBillingProfileManager } from '@/modules/billing/domain/contracts/application/billing-profile-manager';
import type { BillingPermissionQuestion } from '@/modules/billing/domain/permissions/billing-access';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import { assertPermission } from '@/modules/core/api/auth/permission-access';
import {
  requestCaller,
  requestModulesOn,
} from '@/modules/core/api/utils/request-caller';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/** The Active Church's Billing Profile: the Owner and Finance only. */
export class BillingProfileController implements FastifyController {
  readonly prefix = '/billing/profile';

  private readonly billingProfileManager: IBillingProfileManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<BillingPermissionQuestion>;

  constructor({
    billingProfileManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: BillingProfileControllerDependencies) {
    this.billingProfileManager = billingProfileManager;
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
    const { authorityGuard } = this;

    app.get(
      '',
      {
        schema: {
          tags: ['billing'],
          operationId: 'getBillingProfile',
          summary: "Read the Active Church's Billing Profile",
          description:
            "Who pays the Church's Bills: the saved Billing Profile, or, while none is saved, a prefill from the Church Legal Profile and Main Address marked not saved. Reading writes nothing. Only who may see the Church's bills: the Owner and Finance, who need no access to the Church settings for the prefill.",
          response: {
            200: billingProfileResponseSchema,
            ...authErrorResponses,
          },
        },
      },
      async (request, reply) => {
        const { churchId } = requestCaller({ request });
        const question = {
          permission: 'billing:bills.view',
          record: { churchId },
        } as const;
        await assertPermission({ authorityGuard, request, question });
        const answer = await this.billingProfileManager.get({ churchId });
        const paidModuleOn = requestModulesOn({ request }).length > 0;
        return reply.send(responseOf({ answer, paidModuleOn }));
      },
    );

    app.put(
      '',
      {
        schema: {
          tags: ['billing'],
          operationId: 'saveBillingProfile',
          summary: "Save the Active Church's Billing Profile",
          description:
            "Writes the whole Billing Profile: legal name, a CPF or CNPJ (the alphanumeric CNPJ included; a mask is accepted, it is stored uppercase without one), billing email and address. A document whose check digits are wrong is refused with DOCUMENT_INVALID and nothing is saved. Who saved it and when is audited, without the document. Only who may change the Church's bills: the Owner and Finance.",
          body: saveBillingProfileBodySchema,
          response: {
            200: billingProfileResponseSchema,
            ...authErrorResponses,
            422: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { churchId, userId: actorId } = requestCaller({ request });
        const question = {
          permission: 'billing:bills.change',
          record: { churchId },
        } as const;
        await assertPermission({ authorityGuard, request, question });
        const outcome = await this.billingProfileManager.save({
          churchId,
          actorId,
          profile: request.body,
        });
        if (outcome.kind === 'document-invalid') {
          throw new RefusalError({ code: 'DOCUMENT_INVALID' });
        }
        if (outcome.kind === 'forbidden') {
          throw new RefusalError({ code: 'FORBIDDEN' });
        }
        const paidModuleOn = requestModulesOn({ request }).length > 0;
        return reply.send(responseOf({ answer: outcome, paidModuleOn }));
      },
    );
  }
}

function responseOf({ answer, paidModuleOn }: ResponseOfInput) {
  const { read, courtesyHidesAlert } = answer;
  if (read.saved) {
    const { savedAt, profile } = read;
    return {
      saved: true,
      paidModuleOn,
      courtesyHidesAlert,
      savedAt,
      ...profile,
    };
  }
  const { prefill } = read;
  return {
    saved: false,
    paidModuleOn,
    courtesyHidesAlert,
    savedAt: null,
    ...prefill,
  };
}
