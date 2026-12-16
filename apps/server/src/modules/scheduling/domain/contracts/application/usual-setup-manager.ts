import type { TimeOfDay } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { EventTemplateId } from '../../branded-ids/event-template-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { TemplateTimeBlockId } from '../../branded-ids/template-time-block-id';
import type { EventTemplate } from '../../entities/event-template';
import type { DefaultDirection, Ministry } from '../../entities/ministry';
import type { TemplateTimeBlock } from '../../entities/template-time-block';
import type {
  UsualSetup,
  UsualSetupEntryInput,
} from '../../entities/usual-setup';
import type { IParticipationReader } from './participation-reader';
import type { EventTemplateRepository } from '@/domain/contracts/infrastructure/event-template.repository';
import type { MinistryRepository } from '@/domain/contracts/infrastructure/ministry.repository';
import type { MinistrySchedulingSettingsRepository } from '@/domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { UnitOfWork } from '@/domain/contracts/infrastructure/unit-of-work';
import type { UsualSetupRepository } from '@/domain/contracts/infrastructure/usual-setup.repository';
import type { UsuallyServesRepository } from '@/domain/contracts/infrastructure/usually-serves.repository';

export interface ListUsualSetupBlocksInput {
  churchId: ChurchId;
  ministryId: MinistryId;
}

export interface SaveUsualSetupBlockInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  entry: UsualSetupEntryInput;
}

/** A current TemplateTimeBlock with the Ministry's saved entry for it, if any. */
export interface UsualSetupBlockView {
  templateId: EventTemplateId;
  templateName: string;
  /** The weekday of a template weekly on exactly one weekday; otherwise null. */
  weekday: number | null;
  sourceTemplateTimeBlockId: TemplateTimeBlockId;
  label: string;
  startTime: TimeOfDay;
  endTime: TimeOfDay;
  order: number;
  entry?: UsualSetup;
  /** Derived, never stored: a serving manual split no longer fits the block. */
  needsReview: boolean;
}

export interface ToUsualSetupBlockViewInput {
  template: EventTemplate;
  block: TemplateTimeBlock;
  entry: UsualSetup | undefined;
}

export interface SetDefaultDirectionInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  defaultDirection: DefaultDirection;
}

/** A Ministry with the direction just set. */
export interface MinistryDirection {
  ministry: Ministry;
  defaultDirection: DefaultDirection;
}

export interface DbUsualSetupManagerDependencies {
  eventTemplateRepository: EventTemplateRepository;
  ministryRepository: MinistryRepository;
  ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
  unitOfWork: UnitOfWork;
  usualSetupRepository: UsualSetupRepository;
  /** Core's usual serves answer, which a save writes before the staffing. */
  usuallyServesRepository: UsuallyServesRepository;
  participationReader: IParticipationReader;
}

export interface IUsualSetupManager {
  /** Every current block by template name and block order, saved or not. */
  listUsualSetupBlocks(
    input: ListUsualSetupBlocksInput,
  ): Promise<UsualSetupBlockView[]>;
  /** Saves one block's entry, leaving the Ministry's other blocks untouched. */
  saveUsualSetupBlock(
    input: SaveUsualSetupBlockInput,
  ): Promise<UsualSetupBlockView>;
  /** `NotFoundError` when the Ministry is not the Church's. */
  setDefaultDirection(
    input: SetDefaultDirectionInput,
  ): Promise<MinistryDirection>;
}
