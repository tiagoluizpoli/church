import type { FastifyRequest } from 'fastify';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type {
  IScheduleExportReader,
  ScheduleExportData,
  ScheduleExportPart,
} from '../../domain/contracts/application/schedule-export-reader';
import type { SessionGateway } from '../../domain/contracts/infrastructure';
import type {
  ScheduleExportParams,
  ScheduleExportPer,
  ScheduleExportRangeQuery,
} from '../dtos/schedule-export.dto';

export interface ScheduleExportControllerDependencies {
  scheduleExportReader: IScheduleExportReader;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard;
}

export interface ScheduleExportReadInput {
  request: FastifyRequest;
  params: ScheduleExportParams;
  /** The route's range and split; the rest of its query is the route's own. */
  range: ScheduleExportRangeQuery;
}

export interface ScheduleExportPartInput {
  data: ScheduleExportData;
  /** The whole export, or one part of it. */
  per: ScheduleExportPer;
  /** 1-based. */
  part: number;
}

/** The data one file renders, and the part it names when it holds only one. */
export interface ScheduleExportFilePart {
  data: ScheduleExportData;
  part?: ScheduleExportPart;
}
