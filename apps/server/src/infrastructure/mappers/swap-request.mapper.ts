import { fromDate } from '@lunalabs/time';
import type {
  AssignmentId,
  ChurchId,
  RoleId,
  SectorId,
  ShiftId,
  SwapRequestId,
  UndoKey,
  UserId,
  VolunteerId,
} from '../../domain/branded-ids';
import {
  SwapRequest,
  type SwapRequestCoverRestore,
  type SwapRequestStatus,
} from '../../domain/entities/swap-request';
import type { MapSwapRequestInput } from './swap-request.mapper.types';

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
