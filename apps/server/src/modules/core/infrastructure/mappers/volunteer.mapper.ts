import { fromDate } from '@lunalabs/time';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type { UserId } from '../../domain/branded-ids/user-id';
import type { VolunteerId } from '../../domain/branded-ids/volunteer-id';
import type { VolunteerProps } from '../../domain/entities/volunteer';
import { Volunteer } from '../../domain/entities/volunteer';
import type { MapVolunteerInput } from './volunteer.mapper.types';

export function mapVolunteer({
  row,
  name,
  photoKey,
}: MapVolunteerInput): Volunteer {
  const props: VolunteerProps = {
    churchId: row.churchId as ChurchId,
    userId: row.userId as UserId,
    status: row.status as VolunteerProps['status'],
    notes: row.notes ?? undefined,
    leftAt: row.leftAt ? fromDate({ date: row.leftAt }) : undefined,
    successorVolunteerId:
      (row.successorVolunteerId as VolunteerId) ?? undefined,
    name: name ?? undefined,
    photoKey: photoKey ?? undefined,
  };

  return new Volunteer({
    props,
    id: row.id as VolunteerId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}
