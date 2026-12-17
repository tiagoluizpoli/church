import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type { INotificationManager } from '../../domain/contracts/application/notification-manager';
import type { SessionGateway } from '../../domain/contracts/infrastructure/session-gateway';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import {
  type MemberNotificationSchemas,
  markedResponseSchema,
  memberNotificationParamsSchema,
  notificationMinistryOptionsResponseSchema,
} from '../dtos/member-notification.dto';
import { requestCaller } from '../utils/request-caller';
import type { NotificationControllerDependencies } from './notification-controller.types';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';
import { withPageLimit } from '@/shared/api/dtos/page-limit.dto';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/**
 * A Church Member's own inbox. The session supplies User and Active Church —
 * no Volunteer profile is required and callers cannot choose an owner.
 */
export class NotificationController implements FastifyController {
  readonly prefix = '';

  private readonly notificationManager: INotificationManager;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard;
  private readonly maxPageSize: number;
  private readonly memberNotifications: MemberNotificationSchemas;

  constructor({
    notificationManager,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
    maxPageSize,
    memberNotifications,
  }: NotificationControllerDependencies) {
    this.notificationManager = notificationManager;
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
    this.maxPageSize = maxPageSize;
    this.memberNotifications = memberNotifications;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    const {
      memberNotificationListResponseSchema,
      memberNotificationMapper,
      memberNotificationsQuerystringSchema,
    } = this.memberNotifications;
    registerActiveChurchPreValidation({
      app,
      resolver: this.activeChurchResolver,
      sessionGateway: this.sessionGateway,
    });

    // Every route is the caller's own inbox: the owner is the session User,
    // never a parameter, so member-level access is the only rule to ask.
    app.addHook('preHandler', async (request) => {
      const caller = requestCaller({ request });
      const { churchId } = caller;
      const decision = await this.authorityGuard.decideAuthority({
        ...caller,
        action: 'access',
        resource: { type: 'church', churchId },
        scope: 'function',
      });
      if (!decision.allowed) throw new RefusalError({ code: 'FORBIDDEN' });
    });

    const refusals = {
      ...authErrorResponses,
      409: errorResponseSchema,
      422: errorResponseSchema,
    };

    app.get(
      '/notifications',
      {
        schema: {
          tags: ['notifications'],
          operationId: 'getNotifications',
          summary: "List the caller's Notifications",
          description:
            "List the caller's own Notifications in the Active Church, newest first, with the unread count of the whole inbox. Optional filters narrow the items, never the count: `unread`, `category`, `ministryId` (rows naming that Ministry, among others or alone) and `from`/`to` (inclusive Church-local days the row was created on; `from` after `to` is a 422).",
          querystring: withPageLimit({
            querystring: memberNotificationsQuerystringSchema,
            maxPageSize: this.maxPageSize,
          }).refine(({ from, to }) => !from || !to || from <= to, {
            message: '`from` must not be after `to`',
            path: ['to'],
          }),
          response: { 200: memberNotificationListResponseSchema, ...refusals },
        },
      },
      async (request, reply) => {
        const page = await this.notificationManager.list({
          ...request.query,
          userId: request.userId,
          churchId: request.churchId,
        });
        return reply.send(memberNotificationMapper.listToResponse(page));
      },
    );

    app.get(
      '/notifications/ministries',
      {
        schema: {
          tags: ['notifications'],
          operationId: 'getNotificationMinistryOptions',
          summary: "List the Ministries the caller's Notifications name",
          description:
            "The Ministry filter's options: the Ministries the caller's own Notifications in the Active Church name, by current name then id.",
          response: {
            200: notificationMinistryOptionsResponseSchema,
            ...refusals,
          },
        },
      },
      async (request, reply) => {
        const items = await this.notificationManager.listMinistryOptions({
          userId: request.userId,
          churchId: request.churchId,
        });
        return reply.send({ items });
      },
    );

    app.patch(
      '/notifications/:notificationId',
      {
        schema: {
          tags: ['notifications'],
          operationId: 'markNotificationRead',
          summary: 'Mark a Notification read',
          description:
            "Mark one of the caller's own Notifications as read. Repeating it keeps the first read Instant.",
          params: memberNotificationParamsSchema,
          response: {
            200: markedResponseSchema,
            404: errorResponseSchema,
            ...refusals,
          },
        },
      },
      async (request, reply) => {
        await this.notificationManager.markRead({
          userId: request.userId,
          churchId: request.churchId,
          notificationId: request.params.notificationId,
        });
        return reply.status(200).send({ marked: true });
      },
    );

    app.post(
      '/notifications/read-all',
      {
        schema: {
          tags: ['notifications'],
          operationId: 'markAllNotificationsRead',
          summary: 'Mark all Notifications read',
          description:
            'Mark every unread Notification of the caller in the Active Church as read, including those not yet loaded.',
          response: { 201: markedResponseSchema, ...refusals },
        },
      },
      async (request, reply) => {
        await this.notificationManager.markAllRead({
          userId: request.userId,
          churchId: request.churchId,
        });
        return reply.status(201).send({ marked: true });
      },
    );
  }
}
