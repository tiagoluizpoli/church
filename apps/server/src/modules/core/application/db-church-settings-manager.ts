import { churchSlugRefusal } from '@church/domain-rules/church-slug';
import { NotFoundError } from '@lunalabs/building-blocks';
import type { ObjectStorage } from '@lunalabs/file-storage';
import type { ChurchAddressUsage } from '../domain/church-address';
import { isChurchLogoKey } from '../domain/church-logo';
import type { ChurchSlugAvailability } from '../domain/church-settings';
import type {
  ChurchSettingsView,
  DbChurchSettingsManagerDependencies,
  GetChurchAddressUsageInput,
  GetChurchSettingsInput,
  IChurchSettingsManager,
  RefuseTakenIdentityInput,
  RestoreChurchLogoInput,
  SlugAvailabilityInput,
  UpdateChurchSettingsInput,
  UploadChurchLogoInput,
} from '../domain/contracts/application/church-settings-manager';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import { LogoKeyInvalidError } from '../domain/errors/church-logo';
import { ChurchSettingsTakenError } from '../domain/errors/church-settings-taken';
import { ChurchSlugTakenError } from '../domain/errors/church-slug-taken';
import { storeChurchLogo } from './church-logo-pipeline';
import { churchLogoUrl } from './church-logo-url';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export class DbChurchSettingsManager implements IChurchSettingsManager {
  private readonly churchRepository: ChurchRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly objectStorage: ObjectStorage;
  private readonly publicOrigin: string;

  constructor({
    churchRepository,
    unitOfWork,
    objectStorage,
    publicOrigin,
  }: DbChurchSettingsManagerDependencies) {
    this.churchRepository = churchRepository;
    this.unitOfWork = unitOfWork;
    this.objectStorage = objectStorage;
    this.publicOrigin = publicOrigin.replace(/\/+$/, '');
  }

  async getChurchSettings({
    churchId,
  }: GetChurchSettingsInput): Promise<ChurchSettingsView> {
    const settings = await this.churchRepository.getSettings({ id: churchId });
    return {
      ...settings,
      logoUrl: churchLogoUrl({
        objectStorage: this.objectStorage,
        logoKey: settings.logoKey,
      }),
      publicOrigin: this.publicOrigin,
    };
  }

  async getAddressUsage({
    churchId,
    addressIds,
  }: GetChurchAddressUsageInput): Promise<ChurchAddressUsage> {
    const usage = await this.churchRepository.getAddressUsage({
      id: churchId,
      addressIds,
    });
    if (!usage)
      throw new NotFoundError(
        `Church Address not found: ${addressIds.join(', ')}`,
      );
    return usage;
  }

  async getSlugAvailability({
    churchId,
    slug,
  }: SlugAvailabilityInput): Promise<ChurchSlugAvailability> {
    const refusal = churchSlugRefusal(slug);
    if (refusal === 'RESERVED') return 'reserved';
    if (refusal) return 'invalid';
    return this.churchRepository.slugAvailability({ id: churchId, slug });
  }

  async updateChurchSettings({
    churchId,
    changes,
  }: UpdateChurchSettingsInput): Promise<ChurchSettingsView> {
    await this.unitOfWork.run(async (tx) => {
      await this.refuseTakenIdentity({ churchId, changes, tx });
      await this.churchRepository.saveSettings({ id: churchId, changes, tx });
    });
    return this.getChurchSettings({ churchId });
  }

  /**
   * A slug another Church holds is refused; when its CNPJ is taken too, both
   * refusals come in one answer, so the admin never fixes one only to meet the other.
   */
  private async refuseTakenIdentity({
    churchId,
    changes,
    tx,
  }: RefuseTakenIdentityInput): Promise<void> {
    const { slug, legalProfile } = changes;
    if (slug === undefined) return;
    const availability = await this.churchRepository.slugAvailability({
      id: churchId,
      slug,
      tx,
    });
    if (availability !== 'taken') return;
    const cnpjTaken =
      legalProfile !== null &&
      (await this.churchRepository.legalDocumentHeldElsewhere({
        id: churchId,
        cnpj: legalProfile.cnpj,
        tx,
      }));
    if (cnpjTaken) throw new ChurchSettingsTakenError();
    throw new ChurchSlugTakenError(slug);
  }

  async uploadLogo({
    churchId,
    bytes,
  }: UploadChurchLogoInput): Promise<ChurchSettingsView> {
    const key = await storeChurchLogo({
      objectStorage: this.objectStorage,
      churchId,
      bytes,
    });
    const saved = await this.churchRepository.saveLogoKey({
      id: churchId,
      logoKey: key,
    });
    if (!saved) {
      // Deleted while the file was stored (W8): its own cleanup may have run before this put.
      await this.objectStorage.delete({ key });
      throw new NotFoundError(`Church not found: ${churchId}`);
    }
    return this.getChurchSettings({ churchId });
  }

  async removeLogo({
    churchId,
  }: GetChurchSettingsInput): Promise<ChurchSettingsView> {
    await this.churchRepository.saveLogoKey({ id: churchId, logoKey: null });
    return this.getChurchSettings({ churchId });
  }

  async restoreLogo({
    churchId,
    key,
  }: RestoreChurchLogoInput): Promise<ChurchSettingsView> {
    // A key whose object is gone would serve a 404 the edge then caches.
    const restorable =
      isChurchLogoKey({ churchId, key }) &&
      (await this.objectStorage.exists({ key }));
    if (!restorable) throw new LogoKeyInvalidError();
    await this.churchRepository.saveLogoKey({ id: churchId, logoKey: key });
    return this.getChurchSettings({ churchId });
  }
}
