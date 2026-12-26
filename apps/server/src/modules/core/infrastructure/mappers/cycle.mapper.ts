import { fromDateColumn } from '@lunalabs/time';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type { CycleId } from '../../domain/branded-ids/cycle-id';
import type { CycleProps } from '../../domain/entities/cycle';
import { Cycle } from '../../domain/entities/cycle';
import type { CycleRow } from './cycle.mapper.types';

export function mapCycle(row: CycleRow): Cycle {
  const props: CycleProps = {
    churchId: row.churchId as ChurchId,
    name: row.name,
    startDate: fromDateColumn({ date: row.startDate }),
    endDate: fromDateColumn({ date: row.endDate }),
    state: row.state as CycleProps['state'],
    hasBeenOpened: row.hasBeenOpened,
  };

  return new Cycle({
    props,
    id: row.id as CycleId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}
