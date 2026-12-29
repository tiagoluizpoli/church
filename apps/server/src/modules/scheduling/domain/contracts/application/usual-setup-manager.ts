import type { TimeOfDay } from '@lunalabs/time';
import type {
  UsualSetup,
  UsualSetupEntryInput,
} from '../../entities/usual-setup';
import type { IParticipationReader } from './participation-reader';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventTemplateId } from '@/modules/core/domain/branded-ids/event-template-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { TemplateTimeBlockId } from '@/modules/core/domain/branded-ids/template-time-block-id';
import type { EventTemplateRepository } from '@/modules/core/domain/contracts/infrastructure/event-template.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { UsuallyServesRepository } from '@/modules/core/domain/contracts/infrastructure/usually-serves.repository';
import type { EventTemplate } from '@/modules/core/domain/entities/event-template';
import type {
  DefaultDirection,
  Ministry,
} from '@/modules/core/domain/entities/ministry';
import type { TemplateTimeBlock } from '@/modules/core/domain/entities/template-time-block';
import type { MinistrySchedulingSettingsRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { UsualSetupRepository } from '@/modules/scheduling/domain/contracts/infrastructure/usual-setup.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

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

export interface MinistryInTransactionInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx: TransactionContext;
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
  /**
   * Saves one block's entry, leaving the Ministry's other blocks untouched.
   * `MinistryNotServingError` once the Ministry stopped serving Scheduling.
   */
  saveUsualSetupBlock(
    input: SaveUsualSetupBlockInput,
  ): Promise<UsualSetupBlockView>;
  /** `NotFoundError` when the Ministry is not the Church's; refused once stopped, as a save. */
  setDefaultDirection(
    input: SetDefaultDirectionInput,
  ): Promise<MinistryDirection>;
}
