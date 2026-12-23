import { churchAddress, churchLegalProfile } from '@church/db';
import { and, eq } from 'drizzle-orm';
import type {
  ChurchLegalDetails,
  ChurchLegalDetailsRepository,
  ChurchPostalAddress,
  FindChurchLegalDetailsInput,
} from '../../domain/contracts/infrastructure/church-legal-details.repository';
import type { DrizzleChurchLegalDetailsRepositoryInput } from './drizzle-church-legal-details.repository.types';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleChurchLegalDetailsRepository
  implements ChurchLegalDetailsRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleChurchLegalDetailsRepositoryInput) {
    this.db = db;
  }

  async find({
    churchId,
  }: FindChurchLegalDetailsInput): Promise<ChurchLegalDetails> {
    // list-order: one legal profile per church (primary key)
    const [legal] = await this.db
      .select({
        legalName: churchLegalProfile.legalName,
        cnpj: churchLegalProfile.documentNumber,
      })
      .from(churchLegalProfile)
      .where(eq(churchLegalProfile.churchId, churchId));
    // list-order: at most one Main Address per church (church_address_main_idx)
    const [main] = await this.db
      .select({
        street: churchAddress.street,
        number: churchAddress.number,
        complement: churchAddress.complement,
        bairro: churchAddress.bairro,
        city: churchAddress.city,
        uf: churchAddress.uf,
        cep: churchAddress.cep,
      })
      .from(churchAddress)
      .where(
        and(
          eq(churchAddress.churchId, churchId),
          eq(churchAddress.isMain, true),
        ),
      );
    return {
      legalName: legal?.legalName ?? null,
      cnpj: legal?.cnpj ?? null,
      mainAddress: main
        ? { ...main, uf: main.uf as ChurchPostalAddress['uf'] }
        : null,
    };
  }
}
