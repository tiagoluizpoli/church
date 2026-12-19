import type { MinistryId } from '../domain/branded-ids/ministry-id';
import type { IInboxPageRewording } from '../domain/contracts/application/notification-kind-registry';
import type {
  IVolunteerHomeAnswer,
  VolunteerHomeAnswerPart,
} from '../domain/contracts/application/volunteer-home-answer';
import type {
  DbVolunteerHomeManagerDependencies,
  GetDashboardInput,
  IVolunteerHomeManager,
  VolunteerDashboard,
} from '../domain/contracts/application/volunteer-home-manager';
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type { NotificationRepository } from '../domain/contracts/infrastructure/notification.repository';
import type { VolunteerRepository } from '../domain/contracts/infrastructure/volunteer.repository';
import type { NotificationOwner } from '../domain/entities/notification';
import { isModuleOn } from '../domain/module-state';

const NOTIFICATION_PREVIEW_LIMIT = 3;

/** Core's Home: notifications and Ministry options, with each Module's answer. */
export class DbVolunteerHomeManager implements IVolunteerHomeManager {
  private readonly volunteerRepo: VolunteerRepository;
  private readonly ministryRepo: MinistryRepository;
  private readonly notificationRepo: NotificationRepository;
  private readonly notificationKinds: IInboxPageRewording<NotificationOwner>;
  private readonly homeAnswers: IVolunteerHomeAnswer[];

  constructor({
    volunteerRepo,
    ministryRepo,
    notificationRepo,
    notificationKinds,
    homeAnswers,
  }: DbVolunteerHomeManagerDependencies) {
    this.volunteerRepo = volunteerRepo;
    this.ministryRepo = ministryRepo;
    this.notificationRepo = notificationRepo;
    this.notificationKinds = notificationKinds;
    this.homeAnswers = homeAnswers;
  }

  async getDashboard(input: GetDashboardInput): Promise<VolunteerDashboard> {
    const { userId, volunteerId, churchId, modulesOn } = input;

    const memberMinistryIds = await this.volunteerRepo.listMemberMinistryIds({
      churchId,
      volunteerId,
    });
    const allMinistries = await this.ministryRepo.listByChurch({ churchId });
    const ministries = allMinistries
      .filter((m) => memberMinistryIds.includes(m.id as MinistryId))
      .map((m) => ({ id: m.id as string, name: m.name }));

    const askedAnswers = this.homeAnswers.filter(({ module }) =>
      isModuleOn({ module, modulesOn }),
    );
    const parts = await Promise.all(
      askedAnswers.map((homeAnswer) =>
        homeAnswer.answer({ userId, volunteerId, churchId, ministries }),
      ),
    );
    const answered: Required<VolunteerHomeAnswerPart> = Object.assign(
      {
        nextAssignment: null,
        upcomingAssignments: [],
        servingHistory: [],
        scheduledByMonth: [],
      },
      ...parts,
    );

    const [unreadNotificationCount, notificationPreviewResult] =
      await Promise.all([
        this.notificationRepo.countUnread({
          scopeId: churchId,
          recipientId: userId,
        }),
        this.notificationRepo.list({
          scopeId: churchId,
          recipientId: userId,
          limit: NOTIFICATION_PREVIEW_LIMIT,
        }),
      ]);
    const notificationPreview = await this.notificationKinds.rewordInboxPage({
      owner: { userId, churchId },
      notices: notificationPreviewResult.items,
    });

    const defaultMinistryId =
      answered.upcomingAssignments[0]?.ministryId ?? ministries[0]?.id;

    return {
      upcomingAssignments: answered.upcomingAssignments,
      nextAssignment: answered.nextAssignment,
      unreadNotificationCount,
      notificationPreview,
      defaultMinistryId,
      ministryOptions: ministries,
      servingHistory: answered.servingHistory,
      scheduledByMonth: answered.scheduledByMonth,
    };
  }
}
