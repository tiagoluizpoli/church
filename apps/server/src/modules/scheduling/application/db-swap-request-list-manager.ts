import { NotFoundError } from '@lunalabs/building-blocks';
import { now } from '@lunalabs/time';
import type {
  DbSwapRequestListManagerDependencies,
  ISwapRequestListManager,
  LeaderSwapRequestRead,
  ListLeaderSwapRequestsCommand,
  ReadLeaderSwapRequestCommand,
  ScheduleSwapRequests,
} from '../domain/contracts/application/swap-request-list-manager';
import type { SwapRequestRepository } from '../domain/contracts/infrastructure/swap-request.repository';
import { isSwapRequestExpired } from '../domain/entities/swap-request';

export class DbSwapRequestListManager implements ISwapRequestListManager {
  private readonly swapRequestRepo: SwapRequestRepository;

  constructor({ swapRequestRepo }: DbSwapRequestListManagerDependencies) {
    this.swapRequestRepo = swapRequestRepo;
  }

  async listForLeader(input: ListLeaderSwapRequestsCommand) {
    const rows = await this.swapRequestRepo.listForLeader(input);
    const at = now();
    const schedules = new Map<string, ScheduleSwapRequests>();
    for (const { cycleId, looking, ...row } of rows) {
      const schedule = schedules.get(cycleId) ?? {
        cycleId,
        openCount: 0,
        requests: [],
      };
      const expired = isSwapRequestExpired({
        status: row.status,
        shiftStart: row.startsAt,
        at,
      });
      const status = row.status === 'open' && !expired ? 'open' : 'expired';
      if (status === 'open') schedule.openCount += 1;
      schedule.requests.push({
        ...row,
        status,
        looking: looking && {
          name: looking.name,
          isMine: looking.userId === input.userId,
          since: looking.since,
          shared: looking.shared,
        },
      });
      schedules.set(cycleId, schedule);
    }
    return { schedules: [...schedules.values()] };
  }

  async readForLeader(
    input: ReadLeaderSwapRequestCommand,
  ): Promise<LeaderSwapRequestRead> {
    const row = await this.swapRequestRepo.findForLeader(input);
    if (!row) throw new NotFoundError('Swap request not found');
    const {
      replacementName,
      closedByName,
      closedAt,
      status: stored,
      ...facts
    } = row;
    const expired = isSwapRequestExpired({
      status: stored,
      shiftStart: row.startsAt,
      at: now(),
    });
    const status = expired ? 'expired' : stored;
    return {
      ...facts,
      status,
      coveredBy: status === 'covered' ? replacementName : undefined,
      resolvedBy: status === 'open' ? undefined : closedByName,
      resolvedAt: status === 'open' ? undefined : closedAt,
    };
  }
}
