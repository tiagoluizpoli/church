import { fromDate } from '@lunalabs/time';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type { RoleId } from '../../domain/branded-ids/role-id';
import type { RoleProps } from '../../domain/entities/role';
import { Role } from '../../domain/entities/role';
import type { RoleRow } from './role.mapper.types';

export function mapRole(row: RoleRow): Role {
  const props: RoleProps = {
    churchId: row.churchId as ChurchId,
    ministryId: row.ministryId as RoleProps['ministryId'],
    name: row.name,
    archivedAt: row.archivedAt ? fromDate({ date: row.archivedAt }) : undefined,
  };

  return new Role({ props, id: row.id as RoleId });
}
