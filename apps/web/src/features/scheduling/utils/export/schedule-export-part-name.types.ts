import type { ExportPer } from '@church/domain-rules/schedule-export-per';
import type { ExportPartFacts } from '@church/domain-rules/schedule-export-wording';
import type { GetScheduleExportData200PartsItem } from '@/infrastructure/api/churchAPI.schemas';

export interface ExportPartNameInput {
  part: ExportPartFacts;
}

export interface ExportFileGroupsInput {
  parts: GetScheduleExportData200PartsItem[];
  /** Each Separar level's choice. */
  per: readonly ExportPer[];
}
