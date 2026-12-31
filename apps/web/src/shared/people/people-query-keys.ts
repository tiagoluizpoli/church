import type {
  ChurchKeyInput,
  DetailKeyInput,
  ListKeyInput,
  OwnTransferKeyInput,
} from '@/shared/people/people-query-keys.types';

/** Root of every People read; invalidate `peopleQueryKey` to refresh the Active Church's directory and details. */
export const PEOPLE_QUERY_KEY = ['people'] as const;

/** The Ministry filter's reserved value: the members in no visible Ministry. */
export const NO_MINISTRY = 'none';

/** All People reads of one Church: lists now, details and mutations later. */
export function peopleQueryKey({ churchId }: ChurchKeyInput) {
  return [...PEOPLE_QUERY_KEY, churchId] as const;
}

/** Church, then filters: a switch of either reads another key and restarts at the first page. */
export function peopleListQueryKey({ churchId, filters }: ListKeyInput) {
  return [...peopleQueryKey({ churchId }), 'list', filters ?? {}] as const;
}

/** The waiting Ownership Transfer as this reader may see it; under the root, so starting or cancelling one refreshes it. */
export function ownOwnershipTransferQueryKey({
  churchId,
  userId,
}: OwnTransferKeyInput) {
  return [
    ...peopleQueryKey({ churchId }),
    'ownership-transfer',
    userId,
  ] as const;
}

/** One member's detail beneath the Church root, so an authority change that drops the root drops it too. */
export function peopleDetailQueryKey({ churchId, memberId }: DetailKeyInput) {
  return [...peopleQueryKey({ churchId }), 'detail', memberId] as const;
}
