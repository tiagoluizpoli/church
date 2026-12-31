import { fromDate } from '@lunalabs/time';
import type { AssignmentId } from '../../domain/branded-ids/assignment-id';
import type { ShiftId } from '../../domain/branded-ids/shift-id';
import type { SwapRequestId } from '../../domain/branded-ids/swap-request-id';
import {
  SwapRequest,
  type SwapRequestCoverRestore,
  type SwapRequestStatus,
} from '../../domain/entities/swap-request';
import type { MapSwapRequestInput } from './swap-request.mapper.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { SectorId } from '@/modules/core/domain/branded-ids/sector-id';
import type { UndoKey } from '@/modules/core/domain/branded-ids/undo-key';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';

export function mapSwapRequest({ row }: MapSwapRequestInput): SwapRequest {
  return new SwapRequest({
    id: row.id as SwapRequestId,
    props: {
      churchId: row.churchId as ChurchId,
      assignmentId: row.assignmentId as AssignmentId,
      status: row.status as SwapRequestStatus,
      note: row.note ?? undefined,
      reply: row.reply ?? undefined,
      raisedBy: row.raisedBy as UserId,
      raisedAt: fromDate({ date: row.raisedAt }),
      closedBy: (row.closedBy ?? undefined) as UserId | undefined,
      closedAt: row.closedAt ? fromDate({ date: row.closedAt }) : undefined,
      lookingBy: (row.lookingBy ?? undefined) as UserId | undefined,
      lookingSince: row.lookingSince
        ? fromDate({ date: row.lookingSince })
        : undefined,
      lookingShared: row.lookingShared,
      undoWindow:
        row.undoKey && row.undoEndsAt
          ? {
              undoKey: row.undoKey as UndoKey,
              endsAt: fromDate({ date: row.undoEndsAt }),
            }
          : undefined,
      placedMessage: row.placedMessage ?? undefined,
      replacementVolunteerId: (row.replacementVolunteerId ?? undefined) as
        | VolunteerId
        | undefined,
      // Written only by `closeOpenById` from a `SwapRequestCoverRestore`.
      coverRestore: (row.coverRestore ?? undefined) as
        | SwapRequestCoverRestore
        | undefined,
      spot:
        row.shiftId && row.roleId && row.sectorId
          ? {
              shiftId: row.shiftId as ShiftId,
              roleId: row.roleId as RoleId,
              sectorId: row.sectorId as SectorId,
            }
          : undefined,
    },
    createdAt: row.raisedAt,
  });
}
