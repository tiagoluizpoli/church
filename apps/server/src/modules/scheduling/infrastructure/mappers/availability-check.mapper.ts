import { fromDate } from '@lunalabs/time';
import type { AvailabilityCheckId } from '../../domain/branded-ids/availability-check-id';
import type { AvailabilityCheckProps } from '../../domain/entities/availability-check';
import { AvailabilityCheck } from '../../domain/entities/availability-check';
import type { AvailabilityCheckRow } from './availability-check.mapper.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';

export function mapAvailabilityCheck(
  row: AvailabilityCheckRow,
): AvailabilityCheck {
  const props: AvailabilityCheckProps = {
    churchId: row.churchId as ChurchId,
    cycleId: row.cycleId as CycleId,
    ministryMembershipId: row.ministryMembershipId,
    state: row.state as AvailabilityCheckProps['state'],
    confirmedAt: row.confirmedAt
      ? fromDate({ date: row.confirmedAt })
      : undefined,
  };

  return new AvailabilityCheck({
    props,
    id: row.id as AvailabilityCheckId,
    createdAt: row.createdAt,
  });
}
