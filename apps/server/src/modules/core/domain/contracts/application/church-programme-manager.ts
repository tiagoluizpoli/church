import type { ChurchId } from '../../branded-ids/church-id';
import type { RegularActivity } from '../../entities/regular-activity';
import type { ChurchProgrammeRepository } from '@/modules/core/domain/contracts/infrastructure/church-programme.repository';

export interface GetChurchProgrammeInput {
  churchId: ChurchId;
}

export interface IChurchProgrammeManager {
  getProgramme(input: GetChurchProgrammeInput): Promise<RegularActivity[]>;
}

export interface DbChurchProgrammeManagerDependencies {
  programmeRepository: ChurchProgrammeRepository;
}
