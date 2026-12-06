import { role, sector, shift, shiftRequirement } from '@church/db';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { EventTimeBlock } from '../../domain/entities/event-time-block';
import type { ShiftRequirement } from '../../domain/entities/shift-requirement';
import { mapEventTimeBlock } from '../mappers/event-time-block.mapper';
import { mapShiftRequirement } from '../mappers/shift-requirement.mapper';
import type { WithRequirementsInput } from './event-time-block-requirements.types';

/**
 * Maps block rows, in their order, with each block's Shift requirements (Sector
 * name, Role name, then id), read for every block in one query (#1487 P12).
 */
export async function withRequirements({
  db,
  rows,
}: WithRequirementsInput): Promise<EventTimeBlock[]> {
  const byBlock = new Map<string, ShiftRequirement[]>();
  if (rows.length > 0) {
    const requirementRows = await db
      .select({
        requirement: shiftRequirement,
        sectorName: sector.name,
        eventTimeBlockId: shift.eventTimeBlockId,
      })
      .from(shiftRequirement)
      .innerJoin(shift, eq(shift.id, shiftRequirement.shiftId))
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .innerJoin(role, eq(role.id, shiftRequirement.roleId))
      .where(
        inArray(
          shift.eventTimeBlockId,
          rows.map((row) => row.id),
        ),
      )
      .orderBy(
        asc(sql`lower(${sector.name})`),
        asc(sql`lower(${role.name})`),
        asc(shiftRequirement.id),
      );
    for (const {
      requirement,
      sectorName,
      eventTimeBlockId,
    } of requirementRows) {
      const requirements = byBlock.get(eventTimeBlockId) ?? [];
      requirements.push(
        mapShiftRequirement({ row: requirement, sectorName, eventTimeBlockId }),
      );
      byBlock.set(eventTimeBlockId, requirements);
    }
  }
  return rows.map((row) =>
    mapEventTimeBlock({ row, requirements: byBlock.get(row.id) ?? [] }),
  );
}
