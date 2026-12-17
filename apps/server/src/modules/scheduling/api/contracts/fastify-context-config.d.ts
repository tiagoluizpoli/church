export {};

declare module 'fastify' {
  interface FastifyContextConfig {
    /** What `createOwnPermissionHook` asks before the route runs. */
    ownPermission?: import('@/modules/core/domain/permissions/permission-question').VolunteerPermission<
      import('../../domain/permissions/scheduling-access').SchedulingPermissionQuestion
    >;
  }
}
