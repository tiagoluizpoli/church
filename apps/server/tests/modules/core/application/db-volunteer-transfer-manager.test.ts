import { parseInstant } from '@lunalabs/time';
import { describe, expect, it, vi } from 'vitest';
import { DbVolunteerTransferManager } from '@/modules/core/application/db-volunteer-transfer-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { MinistryInvitationId } from '@/modules/core/domain/branded-ids/ministry-invitation-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type {
  ApplyMembershipChangeInput,
  IMinistryMembershipChange,
} from '@/modules/core/domain/contracts/application/ministry-membership-change';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ListChurchModulesInput } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { MinistryInvitationRepository } from '@/modules/core/domain/contracts/infrastructure/ministry-invitation.repository';
import type { RedemptionIdentityGateway } from '@/modules/core/domain/contracts/infrastructure/redemption-identity-gateway';
import type { SecurityLogRepository } from '@/modules/core/domain/contracts/infrastructure/security-log.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import type {
  ExecuteVolunteerTransferInput,
  ExecuteVolunteerTransferOutcome,
  VolunteerTransferRepository,
  VolunteerTransferResult,
} from '@/modules/core/domain/contracts/infrastructure/volunteer-transfer.repository';
import type { Church } from '@/modules/core/domain/entities/church';
import { MinistryInvitation } from '@/modules/core/domain/entities/ministry-invitation';
import type { Volunteer } from '@/modules/core/domain/entities/volunteer';
import type { CoreNotificationRequestSchemas } from '@/modules/core/domain/notification-kinds';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

const DESTINATION_CHURCH_ID = ChurchId.from(
  '11111111-1111-4111-8111-111111111111',
);
const SOURCE_CHURCH_ID = ChurchId.from('22222222-2222-4222-8222-222222222222');
const MINISTRY_INVITATION_ID = MinistryInvitationId.from(
  '33333333-3333-4333-8333-333333333333',
);
const USER_ID = UserId.from('44444444-4444-4444-8444-444444444444');
const DESTINATION_VOLUNTEER_ID = VolunteerId.from(
  '55555555-5555-4555-8555-555555555555',
);
const DESTINATION_CHURCH_NAME = 'Northgate Community Church';
const IDEMPOTENCY_KEY = '66666666-6666-4666-8666-666666666666';
const NOW = new Date('2026-09-15T12:00:00.000Z');
const SOURCE_VOLUNTEER_ID = VolunteerId.from(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
);
const AFFECTED_MINISTRY_ID = MinistryId.from(
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
);
const LEADER_ID = UserId.from('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
const SOURCE_MEMBERSHIP_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const WITHDRAWN_SHIFT = {
  startsAt: parseInstant({ value: '2026-09-20T09:15:00.000Z' }),
  endsAt: parseInstant({ value: '2026-09-20T09:45:00.000Z' }),
  eventTitle: 'Transfer Sunday',
  roleName: 'Greeter',
  sectorName: 'Lobby',
};
const TX = { label: 'transfer-tx' } as unknown as TransactionContext;

function pendingInvitation(
  status: 'pending' | 'accepted' = 'pending',
): MinistryInvitation {
  return new MinistryInvitation({
    props: {
      churchId: DESTINATION_CHURCH_ID,
      ministryId: MinistryId.from('77777777-7777-4777-8777-777777777777'),
      inviteeUserId: USER_ID,
      ministryAccessLevel: 'volunteer',
      status,
      inviterId: UserId.from('88888888-8888-4888-8888-888888888888'),
      expiresAt: parseInstant({ value: '2026-12-01T00:00:00.000Z' }),
      roleIds: [],
    },
    id: MINISTRY_INVITATION_ID,
  });
}

interface HarnessOverrides {
  addressed?: boolean;
  activeProfileChurchId?: ChurchId | null;
  passwordValid?: boolean;
  executeOutcome?: ExecuteVolunteerTransferOutcome;
  invitation?: MinistryInvitation | null;
  completedTransfer?: VolunteerTransferResult | null;
  /** By Church; one left out has Volunteer Scheduling on. */
  modulesOn?: Record<string, string[]>;
  /** A second Module that answers too, in no Church's `modulesOn`. */
  alsoAnswers?: string;
}

function createHarness(overrides: HarnessOverrides = {}) {
  const {
    addressed = true,
    activeProfileChurchId = SOURCE_CHURCH_ID,
    passwordValid = true,
    executeOutcome = {
      kind: 'transferred',
      result: {
        volunteerTransferId: VolunteerId.from(
          '99999999-9999-4999-8999-999999999999',
        ) as never,
        sourceVolunteerId: SOURCE_VOLUNTEER_ID,
        destinationVolunteerId: DESTINATION_VOLUNTEER_ID,
        withdrawnAssignmentCount: 2,
        endedMembershipCount: 1,
      },
      digests: [
        {
          kind: 'transfer_ministry_digest',
          ministryId: AFFECTED_MINISTRY_ID,
          recipientUserIds: [LEADER_ID],
        },
      ],
      grantedMembership: {
        ministryId: MinistryId.from('77777777-7777-4777-8777-777777777777'),
        ministryMembershipId: '88888888-8888-4888-8888-888888888888',
      },
    },
    invitation = pendingInvitation(),
    completedTransfer = null,
    modulesOn = {},
    alsoAnswers,
  } = overrides;

  const invitationRepository = {
    findMinistryInvitationContext: vi.fn().mockResolvedValue(
      invitation
        ? {
            ministryInvitation: invitation,
            email: 'dual@example.test',
            churchName: DESTINATION_CHURCH_NAME,
            ministryName: 'Worship',
            roleNames: [],
          }
        : null,
    ),
    isInvitationAddressedToUser: vi.fn().mockResolvedValue(addressed),
  } as unknown as MinistryInvitationRepository;

  const volunteerRepository = {
    findByUserIdGlobally: vi
      .fn()
      .mockResolvedValue(
        activeProfileChurchId
          ? ({ id: 'vol-b', churchId: activeProfileChurchId } as Volunteer)
          : null,
      ),
  } as unknown as VolunteerRepository;

  const identityGateway = {
    verifyPassword: vi.fn().mockResolvedValue(passwordValid),
  } as unknown as RedemptionIdentityGateway;

  const churchRepository = {
    getById: vi.fn().mockResolvedValue({
      name: 'Riverside Fellowship',
      timezone: 'America/Sao_Paulo',
    } as Church),
    getBySlug: vi.fn(),
    listAdminUserIds: vi.fn(),
    listTimeZones: vi.fn(),
    findMemberEmail: vi.fn(),
    findMemberContact: vi.fn(),
    findUserName: vi.fn(),
    getSettings: vi.fn(),
    saveSettings: vi.fn(),
    slugAvailability: vi.fn(),
    saveLogoKey: vi.fn(),
    findPublicIdentityBySlug: vi.fn(),
    findPublicAddresses: vi.fn(),
    getPublicContactDetails: vi.fn(),
    getAddressUsage: vi.fn(),
    legalDocumentHeldElsewhere: vi.fn(),
  } as ChurchRepository;

  const securityLogRepository: SecurityLogRepository = {
    recordIdentityMismatch: vi.fn().mockResolvedValue(undefined),
  };

  const volunteerTransferRepository = {
    getTransferImpact: vi.fn().mockResolvedValue({
      sourceVolunteerId: SOURCE_VOLUNTEER_ID,
      endedMemberships: [{ ministryName: 'Hospitality' }],
    }),
    // Step 6 runs inside: the one ended membership goes through the answers.
    executeTransfer: vi.fn(
      async ({ endMemberships }: ExecuteVolunteerTransferInput) => {
        if (executeOutcome.kind === 'transferred') {
          await endMemberships({
            volunteerId: SOURCE_VOLUNTEER_ID,
            memberships: [
              {
                membershipId: SOURCE_MEMBERSHIP_ID,
                ministryId: AFFECTED_MINISTRY_ID,
              },
            ],
          });
        }
        return executeOutcome;
      },
    ),
    findTransfer: vi.fn().mockResolvedValue(completedTransfer),
  } as unknown as VolunteerTransferRepository;

  // Scheduling's answer, faked: it withdrew one Assignment in the ended Ministry.
  const membershipChange = {
    module: 'scheduling',
    lock: vi.fn().mockResolvedValue(undefined),
    guard: vi.fn().mockResolvedValue(undefined),
    apply: vi.fn(async ({ change }: ApplyMembershipChangeInput) => ({
      audit: {},
      notice: {},
      ...(change.kind === 'ended' && {
        withdrawn: [
          {
            ministryId: AFFECTED_MINISTRY_ID,
            assignments: [WITHDRAWN_SHIFT],
          },
        ],
      }),
    })),
    undo: vi.fn().mockResolvedValue({}),
    previewTransferredEnd: vi.fn().mockResolvedValue([
      {
        eventName: 'Transfer Sunday',
        eventTimeBlockStart: new Date('2026-09-20T09:00:00Z'),
        roleName: 'Greeter',
      },
    ]),
  } satisfies IMinistryMembershipChange;

  const unitOfWork: UnitOfWork = {
    async run(fn) {
      return fn(TX);
    },
    async runWith({ work }) {
      return this.run(work);
    },
  };

  const notifications: IChurchNotifications<CoreNotificationRequestSchemas> = {
    enqueue: vi.fn().mockResolvedValue(undefined),
  };

  const lockChurch = vi.fn().mockResolvedValue(undefined);
  const manager = new DbVolunteerTransferManager({
    churchAccessRepository: { lockChurch },
    churchRepository,
    identityGateway,
    invitationRepository,
    notifications,
    securityLogRepository,
    unitOfWork,
    volunteerRepository,
    volunteerTransferRepository,
    churchModuleRepository: {
      listOn: async ({ churchId }: ListChurchModulesInput) =>
        modulesOn[churchId] ?? ['scheduling'],
    } as never,
    membershipChanges: [
      membershipChange,
      ...(alsoAnswers ? [{ ...membershipChange, module: alsoAnswers }] : []),
    ],
  });

  return {
    manager,
    lockChurch,
    membershipChange,
    identityGateway,
    notifications,
    securityLogRepository,
    volunteerTransferRepository,
  };
}

const confirmInput = {
  ministryInvitationId: MINISTRY_INVITATION_ID,
  userId: USER_ID,
  destinationChurchName: DESTINATION_CHURCH_NAME,
  password: 'correct-horse-battery-staple',
  idempotencyKey: IDEMPOTENCY_KEY,
  now: NOW,
};

describe('DbVolunteerTransferManager', () => {
  describe('getTransferPreview', () => {
    it('returns the reviewable impact naming both Churches', async () => {
      const { manager } = createHarness();

      const preview = await manager.getTransferPreview({
        ministryInvitationId: MINISTRY_INVITATION_ID,
        userId: USER_ID,
        now: NOW,
      });

      expect(preview).toEqual({
        kind: 'reviewable',
        sourceChurchName: 'Riverside Fellowship',
        sourceChurchTimezone: 'America/Sao_Paulo',
        sourceModulesOn: ['scheduling'],
        destinationChurchName: DESTINATION_CHURCH_NAME,
        endedMemberships: [{ ministryName: 'Hospitality' }],
        withdrawnAssignments: [
          {
            eventName: 'Transfer Sunday',
            eventTimeBlockStart: new Date('2026-09-20T09:00:00Z'),
            roleName: 'Greeter',
          },
        ],
      });
    });

    it('reports no-transfer-needed when there is no active profile elsewhere', async () => {
      const { manager } = createHarness({ activeProfileChurchId: null });

      await expect(
        manager.getTransferPreview({
          ministryInvitationId: MINISTRY_INVITATION_ID,
          userId: USER_ID,
          now: NOW,
        }),
      ).resolves.toEqual({ kind: 'no-transfer-needed' });
    });
  });

  describe('getTransferPreview by Module state', () => {
    const preview = {
      ministryInvitationId: MINISTRY_INVITATION_ID,
      userId: USER_ID,
      now: NOW,
    };

    it.each([
      ['the former Church', SOURCE_CHURCH_ID, 0, []],
      ['the new Church', DESTINATION_CHURCH_ID, 1, ['scheduling']],
    ])('off in %s', async (_, churchId, shown, sourceModulesOn) => {
      const { manager } = createHarness({ modulesOn: { [churchId]: [] } });

      const reviewed = await manager.getTransferPreview(preview);

      expect(reviewed).toMatchObject({
        kind: 'reviewable',
        sourceModulesOn,
        endedMemberships: [{ ministryName: 'Hospitality' }],
      });
      const { withdrawnAssignments } = reviewed as Extract<
        typeof reviewed,
        { kind: 'reviewable' }
      >;
      expect(withdrawnAssignments).toHaveLength(shown);
    });
  });

  describe('confirmTransfer', () => {
    it('rejects a wrong destination name without running the transaction', async () => {
      const { manager, securityLogRepository, volunteerTransferRepository } =
        createHarness();

      const outcome = await manager.confirmTransfer({
        ...confirmInput,
        destinationChurchName: 'Not The Church',
      });

      expect(outcome).toEqual({ kind: 'name-mismatch' });
      expect(
        volunteerTransferRepository.executeTransfer,
      ).not.toHaveBeenCalled();
      expect(
        securityLogRepository.recordIdentityMismatch,
      ).toHaveBeenCalledTimes(1);
    });

    it('rejects a wrong password without running the transaction', async () => {
      const { manager, securityLogRepository, volunteerTransferRepository } =
        createHarness({ passwordValid: false });

      const outcome = await manager.confirmTransfer(confirmInput);

      expect(outcome).toEqual({ kind: 'password-mismatch' });
      expect(
        volunteerTransferRepository.executeTransfer,
      ).not.toHaveBeenCalled();
      expect(
        securityLogRepository.recordIdentityMismatch,
      ).toHaveBeenCalledTimes(1);
    });

    it('threads all three layers and returns the destination Volunteer id', async () => {
      const { manager, identityGateway, volunteerTransferRepository } =
        createHarness();

      const outcome = await manager.confirmTransfer(confirmInput);

      expect(outcome).toEqual({
        kind: 'transferred',
        destinationVolunteerId: DESTINATION_VOLUNTEER_ID,
      });
      expect(identityGateway.verifyPassword).toHaveBeenCalledWith({
        email: 'dual@example.test',
        password: 'correct-horse-battery-staple',
      });
      expect(volunteerTransferRepository.executeTransfer).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER_ID,
          ministryInvitationId: MINISTRY_INVITATION_ID,
          sourceChurchId: SOURCE_CHURCH_ID,
          destinationChurchId: DESTINATION_CHURCH_ID,
          confirmedAt: NOW,
          correlationId: IDEMPOTENCY_KEY,
        }),
      );
    });

    it('locks both Churches first, in ID order, as an Account deletion does', async () => {
      const {
        manager,
        lockChurch,
        membershipChange,
        volunteerTransferRepository,
      } = createHarness();

      await manager.confirmTransfer(confirmInput);

      expect(lockChurch.mock.calls).toEqual([
        [{ churchId: DESTINATION_CHURCH_ID, tx: TX }],
        [{ churchId: SOURCE_CHURCH_ID, tx: TX }],
      ]);
      const lastChurchLock = Math.max(...lockChurch.mock.invocationCallOrder);
      const [firstModuleLock = 0] =
        membershipChange.lock.mock.invocationCallOrder;
      const [transfer = 0] = vi.mocked(
        volunteerTransferRepository.executeTransfer,
      ).mock.invocationCallOrder;
      expect(lastChurchLock).toBeLessThan(firstModuleLock);
      expect(lastChurchLock).toBeLessThan(transfer);
    });

    it("enqueues each digest to its selected Users in the transfer's own transaction", async () => {
      const { manager, notifications } = createHarness();

      await manager.confirmTransfer(confirmInput);

      expect(notifications.enqueue).toHaveBeenCalledTimes(1);
      expect(notifications.enqueue).toHaveBeenCalledWith({
        tx: TX,
        kind: 'transfer_ministry_digest',
        to: [{ userId: LEADER_ID, churchId: SOURCE_CHURCH_ID }],
        data: {
          ministryId: AFFECTED_MINISTRY_ID,
          volunteerId: SOURCE_VOLUNTEER_ID,
          transferCorrelationId: IDEMPOTENCY_KEY,
          withdrawnAssignments: [WITHDRAWN_SHIFT],
        },
        // The mover, so an account deletion can clean the digest (#1777).
        named: { mover: USER_ID },
      });
    });

    it('says nothing of shifts in the digest when the former Church has the Module off', async () => {
      const { manager, membershipChange, notifications } = createHarness({
        modulesOn: { [SOURCE_CHURCH_ID]: [] },
      });

      await manager.confirmTransfer(confirmInput);

      expect(notifications.enqueue).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          data: {
            ministryId: AFFECTED_MINISTRY_ID,
            volunteerId: SOURCE_VOLUNTEER_ID,
            transferCorrelationId: IDEMPOTENCY_KEY,
          },
        }),
      );
      // The answer still ran on both Churches' memberships.
      expect(membershipChange.apply).toHaveBeenCalledTimes(2);
    });

    it.each([
      [
        'only the new Church has it off',
        { modulesOn: { [DESTINATION_CHURCH_ID]: [] } },
      ],
      [
        'another Module that is off answers too, without its own',
        { alsoAnswers: 'finance' },
      ],
    ])('keeps them when %s', async (_, overrides) => {
      const { manager, notifications } = createHarness(overrides);

      await manager.confirmTransfer(confirmInput);

      expect(notifications.enqueue).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          data: expect.objectContaining({
            withdrawnAssignments: [WITHDRAWN_SHIFT],
          }),
        }),
      );
    });

    it('ends the source membership as transferred, then starts the destination one, through the answers', async () => {
      const { manager, membershipChange } = createHarness();

      await manager.confirmTransfer(confirmInput);

      expect(
        membershipChange.apply.mock.calls.map(([{ churchId, change }]) => ({
          churchId,
          change,
        })),
      ).toEqual([
        {
          churchId: SOURCE_CHURCH_ID,
          change: {
            kind: 'ended',
            reason: 'transferred',
            volunteerId: SOURCE_VOLUNTEER_ID,
            correlationId: IDEMPOTENCY_KEY,
          },
        },
        { churchId: DESTINATION_CHURCH_ID, change: { kind: 'started' } },
      ]);
      expect(membershipChange.guard).not.toHaveBeenCalled();
    });

    it('passes an idempotent replay straight through', async () => {
      const { manager, notifications } = createHarness({
        executeOutcome: {
          kind: 'already-transferred',
          result: {
            volunteerTransferId: VolunteerId.from(
              'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            ) as never,
            sourceVolunteerId: VolunteerId.from(
              'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            ),
            destinationVolunteerId: DESTINATION_VOLUNTEER_ID,
            withdrawnAssignmentCount: 2,
            endedMembershipCount: 1,
          },
        },
      });

      await expect(manager.confirmTransfer(confirmInput)).resolves.toEqual({
        kind: 'already-transferred',
        destinationVolunteerId: DESTINATION_VOLUNTEER_ID,
      });
      expect(notifications.enqueue).not.toHaveBeenCalled();
    });

    it('is an identity mismatch when the invitation is not addressed to the caller', async () => {
      const { manager } = createHarness({ addressed: false });

      await expect(manager.confirmTransfer(confirmInput)).resolves.toEqual({
        kind: 'identity-mismatch',
      });
    });

    it('is a terminal NO_TRANSFER_NEEDED failure when nothing is transferable', async () => {
      const { manager } = createHarness({ activeProfileChurchId: null });

      await expect(manager.confirmTransfer(confirmInput)).resolves.toEqual({
        kind: 'terminal-failure',
        reason: 'NO_TRANSFER_NEEDED',
      });
    });

    it('is a terminal INVITATION_UNAVAILABLE failure when the transaction reports one', async () => {
      const { manager } = createHarness({
        executeOutcome: {
          kind: 'terminal-failure',
          reason: 'INVITATION_UNAVAILABLE',
        },
      });

      await expect(manager.confirmTransfer(confirmInput)).resolves.toEqual({
        kind: 'terminal-failure',
        reason: 'INVITATION_UNAVAILABLE',
      });
    });

    it('replays the original success when the same person confirms again after a lost answer', async () => {
      const { manager, identityGateway, volunteerTransferRepository } =
        createHarness({
          invitation: pendingInvitation('accepted'),
          completedTransfer: {
            volunteerTransferId: VolunteerId.from(
              'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            ) as never,
            sourceVolunteerId: SOURCE_VOLUNTEER_ID,
            destinationVolunteerId: DESTINATION_VOLUNTEER_ID,
            withdrawnAssignmentCount: 2,
            endedMembershipCount: 1,
          },
        });

      await expect(manager.confirmTransfer(confirmInput)).resolves.toEqual({
        kind: 'already-transferred',
        destinationVolunteerId: DESTINATION_VOLUNTEER_ID,
      });
      expect(volunteerTransferRepository.findTransfer).toHaveBeenCalledWith({
        userId: USER_ID,
        ministryInvitationId: MINISTRY_INVITATION_ID,
      });
      expect(identityGateway.verifyPassword).not.toHaveBeenCalled();
      expect(
        volunteerTransferRepository.executeTransfer,
      ).not.toHaveBeenCalled();
    });

    it('is still unavailable for a dead invitation this person never transferred with', async () => {
      const { manager } = createHarness({
        invitation: pendingInvitation('accepted'),
      });

      await expect(manager.confirmTransfer(confirmInput)).resolves.toEqual({
        kind: 'terminal-failure',
        reason: 'INVITATION_UNAVAILABLE',
      });
    });

    it('is an identity mismatch, not a replay, for another person', async () => {
      const { manager, volunteerTransferRepository } = createHarness({
        addressed: false,
        invitation: pendingInvitation('accepted'),
      });

      await expect(manager.confirmTransfer(confirmInput)).resolves.toEqual({
        kind: 'identity-mismatch',
      });
      expect(volunteerTransferRepository.findTransfer).not.toHaveBeenCalled();
    });
  });
});
