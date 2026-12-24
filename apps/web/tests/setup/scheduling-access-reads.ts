import type { QueryClient } from '@tanstack/react-query';
import { homeSectionQueryKey } from '@/shared/utils/home-query-keys';

const CHURCH = { churchId: 'church-1', userId: 'u1' };

/** Scheduling reads a member's Roles and level decide, under the keys their screens use. */
export const SCHEDULING_ACCESS_READS = [
  // Início
  homeSectionQueryKey({ section: 'serving', ...CHURCH, parts: ['dashboard'] }),
  homeSectionQueryKey({ section: 'leadership', ...CHURCH }),
  // Minha escala, a shift, and a Ministry's Schedule
  ['my-schedule', CHURCH.userId, CHURCH.churchId, {}],
  ['assignment-detail', 'a-1'],
  ['my-ministry-schedule', 'm-worship', 'c-1'],
  ['availability-checks'],
  ['availability-check', 'check-1'],
  // The prepare screens and Montar escala
  ['prepare-schedules', 'list', CHURCH.churchId, {}],
  ['prepare-schedules', 'one', 'm-worship', 'c-1'],
  ['prepare-cycle-participation', 'm-worship', 'c-1'],
  ['prepare-ask-preview', 'm-worship', 'c-1'],
  ['availability-status', 'c-1', 'm-worship'],
  ['cycle-builder', 'c-1', 'm-worship'],
];

export function seedSchedulingAccessReads(queryClient: QueryClient): void {
  for (const queryKey of SCHEDULING_ACCESS_READS) {
    queryClient.setQueryData(queryKey, { cached: true });
  }
}
