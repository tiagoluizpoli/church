import { parseTimeOfDay } from '@lunalabs/time';
import type { UsualSetupId } from '../../domain/branded-ids/usual-setup-id';
import type {
  UsualSetupHeadcount,
  UsualSetupProps,
  UsualSetupShiftSplit,
} from '../../domain/entities/usual-setup';
import {
  NOT_SERVED_SPLIT,
  UsualSetup,
} from '../../domain/entities/usual-setup';
import type {
  UsualSetupRow,
  UsualSetupStaffingRow,
} from './usual-setup.mapper.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { SectorId } from '@/modules/core/domain/branded-ids/sector-id';
import type { TemplateTimeBlockId } from '@/modules/core/domain/branded-ids/template-time-block-id';

export function mapUsualSetup({ answer, staffing }: UsualSetupRow): UsualSetup {
  const props: UsualSetupProps = {
    churchId: answer.churchId as ChurchId,
    ministryId: answer.ministryId as MinistryId,
    sourceTemplateTimeBlockId:
      answer.templateTimeBlockId as TemplateTimeBlockId,
    serves: answer.serves,
    shiftSplit: staffing
      ? mapShiftSplit(staffing.shiftSplit)
      : NOT_SERVED_SPLIT,
    headcounts: staffing ? staffing.headcounts.map(mapHeadcount) : [],
  };

  // A "no" keeps no staffing row, so it has no stored identity.
  return new UsualSetup({
    props,
    id: staffing?.id as UsualSetupId | undefined,
    createdAt: staffing?.createdAt,
    updatedAt: staffing?.updatedAt,
  });
}

function mapShiftSplit(
  stored: UsualSetupStaffingRow['shiftSplit'],
): UsualSetupShiftSplit {
  if (stored.kind === 'equal') {
    return { kind: 'equal', count: stored.count };
  }

  return {
    kind: 'manual',
    spans: stored.spans.map((span) => ({
      label: span.label,
      startTime: parseTimeOfDay({ value: span.startTime }),
      endTime: parseTimeOfDay({ value: span.endTime }),
    })),
  };
}

function mapHeadcount(
  stored: UsualSetupStaffingRow['headcounts'][number],
): UsualSetupHeadcount {
  return {
    shiftIndex: stored.shiftIndex,
    sectorId: stored.sectorId as SectorId,
    roleId: stored.roleId as RoleId,
    peopleNeeded: stored.peopleNeeded,
  };
}
