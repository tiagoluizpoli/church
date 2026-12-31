import { defineConfig } from 'orval';

export default defineConfig({
  churchApi: {
    input: {
      target: './apps/server/auto-generated-api.yaml',
      filters: {
        mode: 'include',
        tags: [
          'event-time-blocks',
          'assignments',
          'ministries',
          'planning',
          'prepare',
          'assign',
          'caller-capabilities',
          'volunteer',
          'notifications',
          'active-church',
          'redemption',
          'invitations',
          'people',
          'swap-requests',
          'setup',
          'church-settings',
          'public-church-profile',
          'export',
          'billing',
          'account',
        ],
      },
    },
    output: {
      mode: 'tags',
      target: './apps/web/src/infrastructure/api/',
      client: 'axios',
      clean: true,
      override: {
        mutator: {
          path: './apps/web/src/utils/api-client.ts',
          name: 'apiClient',
        },
      },
    },
  },
});
