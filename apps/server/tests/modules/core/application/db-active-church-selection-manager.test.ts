import { NotFoundError } from '@lunalabs/building-blocks';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DbActiveChurchSelectionManager } from '@/modules/core/application/db-active-church-selection-manager';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';

const userId = 'usr_1' as UserId;
const churchAId = 'chu_a' as ChurchId;
const churchBId = 'chu_b' as ChurchId;

const membershipRepository = {
  listByUserId: vi.fn(),
  listComparisonsByUserId: vi.fn(),
  touchOpened: vi.fn(),
};
const authorityManager = { listSchedulingChurchIds: vi.fn() };
const activeChurchResolver = { resolve: vi.fn() };
const churchRepository = { getById: vi.fn() };

function createManager(): DbActiveChurchSelectionManager {
  return new DbActiveChurchSelectionManager({
    membershipRepository: membershipRepository as never,
    authorityManager: authorityManager as never,
    activeChurchResolver: activeChurchResolver as never,
    churchRepository: churchRepository as never,
    objectStorage: {
      publicUrl: ({ key }: { key: string }) => `https://files.test/${key}`,
    },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('DbActiveChurchSelectionManager', () => {
  describe('listSelectableChurches', () => {
    it('lists every Church Membership as a selection option, resolving available areas per Church', async () => {
      membershipRepository.listComparisonsByUserId.mockResolvedValueOnce([
        {
          churchId: churchAId,
          accessLevel: 'admin',
          isOwner: true,
          churchName: 'Church A',
          timezone: 'America/Sao_Paulo',
          logoKey: 'public/churches/chu_a/logo/abc.png',
          accentColor: '#0f766e',
          lastOpenedAt: new Date('2026-07-01T00:00:00.000Z'),
          mainAddress: { bairro: 'Centro', city: 'Campinas', uf: 'SP' },
        },
        {
          churchId: churchBId,
          accessLevel: 'member',
          isOwner: false,
          churchName: 'Church B',
          timezone: 'UTC',
          logoKey: null,
          accentColor: null,
          lastOpenedAt: null,
          mainAddress: null,
        },
      ]);
      authorityManager.listSchedulingChurchIds.mockResolvedValueOnce([
        churchAId,
      ]);
      const manager = createManager();

      const options = await manager.listSelectableChurches({ userId });

      expect(options).toEqual([
        {
          churchId: churchAId,
          name: 'Church A',
          timezone: 'America/Sao_Paulo',
          accessLevel: 'admin',
          isOwner: true,
          availableAreas: ['dashboard', 'scheduling'],
          logoUrl: 'https://files.test/public/churches/chu_a/logo/abc.png',
          accentColor: '#0f766e',
          lastOpenedAt: new Date('2026-07-01T00:00:00.000Z'),
          locality: 'Centro, Campinas/SP',
        },
        {
          churchId: churchBId,
          name: 'Church B',
          timezone: 'UTC',
          accessLevel: 'member',
          isOwner: false,
          availableAreas: ['dashboard'],
          logoUrl: null,
          accentColor: null,
          lastOpenedAt: null,
          locality: null,
        },
      ]);
      expect(
        authorityManager.listSchedulingChurchIds,
      ).toHaveBeenCalledExactlyOnceWith({
        userId,
        churchIds: [churchAId, churchBId],
      });
    });

    it('returns an empty list for a User with no Church Membership', async () => {
      membershipRepository.listComparisonsByUserId.mockResolvedValueOnce([]);
      const manager = createManager();

      const options = await manager.listSelectableChurches({ userId });

      expect(options).toEqual([]);
      expect(authorityManager.listSchedulingChurchIds).not.toHaveBeenCalled();
    });
  });

  describe('selectActiveChurch', () => {
    it('touches "last opened" and returns the resolution when the target Church resolves', async () => {
      membershipRepository.listByUserId.mockResolvedValueOnce([
        { churchId: churchAId },
      ]);
      activeChurchResolver.resolve.mockResolvedValueOnce({
        status: 'resolved',
        churchId: churchAId,
        volunteerId: null,
        autoSelected: false,
      });
      const manager = createManager();

      const result = await manager.selectActiveChurch({
        userId,
        churchId: churchAId,
      });

      expect(result).toEqual({
        status: 'resolved',
        churchId: churchAId,
        volunteerId: null,
        autoSelected: false,
      });
      expect(activeChurchResolver.resolve).toHaveBeenCalledWith({
        userId,
        activeOrganizationId: churchAId,
      });
      expect(membershipRepository.touchOpened).toHaveBeenCalledWith({
        userId,
        churchId: churchAId,
      });
    });

    it('refuses a Church the caller is not in as not found, without resolving or touching another one (#1976)', async () => {
      membershipRepository.listByUserId.mockResolvedValueOnce([
        { churchId: churchAId },
      ]);
      const manager = createManager();

      await expect(
        manager.selectActiveChurch({ userId, churchId: churchBId }),
      ).rejects.toThrow(NotFoundError);
      expect(activeChurchResolver.resolve).not.toHaveBeenCalled();
      expect(membershipRepository.touchOpened).not.toHaveBeenCalled();
    });

    it('refuses as not found when the Membership ends before the Church resolves (#1976)', async () => {
      membershipRepository.listByUserId.mockResolvedValueOnce([
        { churchId: churchAId },
        { churchId: churchBId },
      ]);
      activeChurchResolver.resolve.mockResolvedValueOnce({
        status: 'resolved',
        churchId: churchAId,
        volunteerId: null,
        autoSelected: true,
      });
      const manager = createManager();

      await expect(
        manager.selectActiveChurch({ userId, churchId: churchBId }),
      ).rejects.toThrow(NotFoundError);
      expect(membershipRepository.touchOpened).not.toHaveBeenCalled();
    });
  });

  describe('getChurchTimezone', () => {
    it("returns the Church's IANA timezone", async () => {
      churchRepository.getById.mockResolvedValueOnce({
        timezone: 'America/Sao_Paulo',
      } as never);
      const manager = createManager();

      await expect(
        manager.getChurchTimezone({ churchId: churchAId }),
      ).resolves.toBe('America/Sao_Paulo');
      expect(churchRepository.getById).toHaveBeenCalledWith({ id: churchAId });
    });
  });
});
