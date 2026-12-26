import { beforeEach, describe, expect, it } from 'vitest';
import { churchLegalProfile } from '@/schema/core/church';
import { createChurch } from '@/tenancy';
import { clearDatabase, testDb } from '@/tests/schema/setup';

describe('Church Legal Profile schema', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  async function save(documentNumber: string) {
    const { id: churchId } = await createChurch({
      db: testDb,
      name: 'Igreja',
      slug: 'igreja',
    });
    return testDb
      .insert(churchLegalProfile)
      .values({ churchId, legalName: 'Igreja Ltda', documentNumber })
      .returning();
  }

  it.each([
    ['digits only', '11222333000181'],
    ['letters', '12ABC34501DE35'],
  ])('takes a CNPJ with %s', async (_name, documentNumber) => {
    expect(await save(documentNumber)).toMatchObject([{ documentNumber }]);
  });

  it.each([
    ['in small letters', '12abc34501de35'],
    ['with its mask', '12.ABC.345/01DE-35'],
    ['with a letter in a check digit', '12ABC34501DE3A'],
    ['of thirteen characters', '12ABC34501DE3'],
  ])('refuses a CNPJ %s', async (_name, documentNumber) => {
    await expect(save(documentNumber)).rejects.toMatchObject({
      cause: { constraint: 'church_legal_profile_cnpj_check' },
    });
  });
});
