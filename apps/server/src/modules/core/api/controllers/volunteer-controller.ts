import type { VolunteerId } from '../../domain/branded-ids/volunteer-id';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { IVolunteerHomeManager } from '../../domain/contracts/application/volunteer-home-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import {
  assertPermission,
  assertPermissionHeld,
} from '../auth/permission-access';
import {
  type VolunteerDashboardSchemas,
  volunteerDashboardSchemas,
} from '../dtos/volunteer.dto';
import type { VolunteerControllerDependencies } from './volunteer-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { authErrorResponses } from '@/shared/api/dtos/error-response.dto';

export class VolunteerController implements FastifyController {
  readonly prefix = '/volunteer';
  // `request.volunteerId as VolunteerId` below: this
  // controller's permission is held only with a Volunteer profile, for every
  // route, so `volunteerId` is always present here despite being optional
  // on `FastifyRequest`.

  private readonly volunteerHomeManager: IVolunteerHomeManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;
  private readonly dashboard: VolunteerDashboardSchemas;

  constructor({
    volunteerHomeManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
    memberNotifications,
  }: VolunteerControllerDependencies) {
    this.volunteerHomeManager = volunteerHomeManager;
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
    this.dashboard = volunteerDashboardSchemas({ memberNotifications });
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    const { dashboardResponseSchema, volunteerMapper } = this.dashboard;
    registerActiveChurchPreValidation({
      app,
      resolver: this.activeChurchResolver,
      sessionGateway: this.sessionGateway,
    });
    app.addHook('preValidation', async (request) => {
      const { churchId, volunteerId } = request;
      const access = { authorityGuard: this.authorityGuard, request };
      const permission = 'core:own-dashboard.view';
      await assertPermissionHeld({ ...access, permission });
      // Held only by who serves, so the caller's own profile is there to ask about.
      const record = { churchId, volunteerId: volunteerId as VolunteerId };
      await assertPermission({ ...access, question: { permission, record } });
    });

    app.get(
      '/dashboard',
      {
        schema: {
          tags: ['volunteer'],
          operationId: 'getVolunteerDashboard',
          summary: "Get the caller's Volunteer dashboard",
          description:
            "Get the current Volunteer's dashboard summary for the Active Church.",
          response: { 200: dashboardResponseSchema, ...authErrorResponses },
        },
      },
      async (request, reply) => {
        const dashboard = await this.volunteerHomeManager.getDashboard({
          userId: request.userId,
          volunteerId: request.volunteerId as VolunteerId,
          churchId: request.churchId,
        });
        return reply.send(volunteerMapper.dashboardToResponse(dashboard));
      },
    );
  }
}
