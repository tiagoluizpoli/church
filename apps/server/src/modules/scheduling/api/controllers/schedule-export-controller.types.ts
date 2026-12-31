import type { ExportPer } from '@church/domain-rules/schedule-export-per';
import type { ExportPartStepFacts } from '@church/domain-rules/schedule-export-wording';
import type { FastifyRequest } from 'fastify';
import type {
  IScheduleExportReader,
  ScheduleExportData,
} from '../../domain/contracts/application/schedule-export-reader';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import type {
  ScheduleExportParams,
  ScheduleExportRangeQuery,
} from '../dtos/schedule-export.dto';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';

export interface ScheduleExportControllerDependencies {
  scheduleExportReader: IScheduleExportReader;
  activeChurchResolver: IActiveChurchResolver;
  sessionGateway: SessionGateway;
  authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;
}

export interface ScheduleExportReadInput {
  request: FastifyRequest;
  params: ScheduleExportParams;
  /** The route's range and split; the rest of its query is the route's own. */
  range: ScheduleExportRangeQuery;
}

export interface ScheduleExportPartInput {
  data: ScheduleExportData;
  /** Each Separar level's choice (`exportPerLevels`). */
  per: ExportPer[];
  /** 1-based. */
  part: number;
}

/** The data one file renders, and the part it names when it holds only one. */
export interface ScheduleExportPerLevelsInput {
  /** As the query gives it: one choice, or one per level. */
  per: ExportPer[];
  /** The query's Separar levels. */
  split: readonly string[];
}

export interface ScheduleExportFilePart {
  data: ScheduleExportData;
  /** The Por arquivo cuts the file is named after. */
  path: ExportPartStepFacts[];
}
