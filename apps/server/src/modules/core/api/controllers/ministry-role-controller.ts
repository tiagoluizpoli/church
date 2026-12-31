import { z } from 'zod';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IMinistryRoleManager } from '../../domain/contracts/application/ministry-role-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import { assertMinistryPermission } from '../auth/permission-access';
import {
  archiveBodySchema,
  itemArchiveBlockedResponseSchema,
} from '../dtos/archive-blocker.dto';
import { ministryParamsSchema } from '../dtos/id.dto';
import {
  ministryRoleParamsSchema,
  roleListResponseSchema,
  roleMapper,
  roleNameBodySchema,
  roleResponseSchema,
} from '../dtos/ministry-role.dto';
import type { MinistryRoleControllerDependencies } from './ministry-role-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';

/**
 * The Role registry of a Ministry, for ChurchAdmins and the Ministry's own
 * leaders. The collection read is the active-choice read later specs reuse.
 */
export class MinistryRoleController implements FastifyController {
  readonly prefix = '/ministries';

  private readonly ministryRoleManager: IMinistryRoleManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;

  constructor({
    ministryRoleManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: MinistryRoleControllerDependencies) {
    this.ministryRoleManager = ministryRoleManager;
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
    const authorityGuard = this.authorityGuard;

    app.get(
      '/:ministryId/roles',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'listMinistryRoles',
          params: ministryParamsSchema,
          summary: "List a Ministry's active Roles",
          description:
            'Active Roles of a managed Ministry, alphabetical ignoring case. The active-choice read for new invitations, memberships and headcounts.',
          response: {
            200: roleListResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;
        await assertMinistryPermission({
          permission: 'core:ministry-structure.view',
          authorityGuard,
          request,
          ministryId,
        });
        const roles = await this.ministryRoleManager.list({
          churchId: request.churchId,
          ministryId,
        });
        return reply.send(roleMapper.toResponseList(roles));
      },
    );

    app.post(
      '/:ministryId/roles',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'createMinistryRole',
          params: ministryParamsSchema,
          summary: 'Add a Role to a Ministry',
          description:
            'Add an active Role by name. Active Role names are unique per Ministry ignoring case.',
          body: roleNameBodySchema,
          response: {
            201: roleResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;
        await assertMinistryPermission({
          permission: 'core:ministry-structure.change',
          authorityGuard,
          request,
          ministryId,
        });
        const { name } = request.body;
        const role = await this.ministryRoleManager.create({
          churchId: request.churchId,
          ministryId,
          name,
        });
        return reply.status(201).send(roleMapper.toResponse(role));
      },
    );

    app.patch(
      '/:ministryId/roles/:roleId',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'renameMinistryRole',
          params: ministryRoleParamsSchema,
          summary: 'Rename a Role',
          description:
            'Rename an active Role, keeping its identity, qualifications and history.',
          body: roleNameBodySchema,
          response: {
            200: roleResponseSchema,
            ...authErrorResponses,
            404: errorResponseSchema,
            409: errorResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { params } = request;
        const { ministryId } = params;
        await assertMinistryPermission({
          permission: 'core:ministry-structure.change',
          authorityGuard,
          request,
          ministryId,
        });
        const { name } = request.body;
        const role = await this.ministryRoleManager.rename({
          churchId: request.churchId,
          ministryId,
          roleId: params.roleId,
          name,
        });
        return reply.send(roleMapper.toResponse(role));
      },
    );

    app.post(
      '/:ministryId/roles/:roleId/archive',
      {
        schema: {
          tags: ['ministries'],
          operationId: 'archiveMinistryRole',
          params: ministryRoleParamsSchema,
          body: archiveBodySchema,
          summary: 'Archive a Role',
          description:
            'Hide a Role from new use, keeping qualifications, Memberships and Assignments. Refused with blockers while an upcoming ShiftRequirement or a UsualSetup headcount uses it. While Volunteer Scheduling is off or the Ministry stopped serving it, a UsualSetup headcount is removable instead: refused with the removable Ministries unless `confirmRemoval`, then removed with the archive.',
          response: {
            204: z.null(),
            ...authErrorResponses,
            404: errorResponseSchema,
            409: itemArchiveBlockedResponseSchema,
          },
        },
      },
      async (request, reply) => {
        const { params } = request;
        const { ministryId } = params;
        await assertMinistryPermission({
          permission: 'core:ministry-structure.change',
          authorityGuard,
          request,
          ministryId,
        });
        await this.ministryRoleManager.archive({
          churchId: request.churchId,
          ministryId,
          roleId: params.roleId,
          confirmRemoval: request.body?.confirmRemoval,
        });
        return reply.status(204).send(null);
      },
    );
  }
}
