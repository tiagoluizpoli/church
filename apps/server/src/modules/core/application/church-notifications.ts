import { nowAsDate, toDate } from '@lunalabs/time';
import type {
  ChurchIdentitySnapshot,
  ChurchIdentitySnapshotter,
} from '../domain/contracts/application/church-identity-snapshotter';
import type {
  ChurchNotificationsDependencies,
  EnqueueNotificationInput,
  IChurchNotifications,
} from '../domain/contracts/application/church-notifications';
import type { OutboxRepository } from '../domain/contracts/infrastructure/outbox.repository';
import type {
  NotificationRequest,
  RequestSchemas,
} from '../domain/notification-kinds';
import { resolveNamedPeople } from '../domain/services/notifications/named-people';
import type { NamedFieldsByKind } from '../domain/services/notifications/named-people.types';

export class ChurchNotifications<S extends RequestSchemas>
  implements IChurchNotifications<S>
{
  private readonly outboxRepository: OutboxRepository;
  private readonly churchIdentity: ChurchIdentitySnapshotter;
  private readonly schemas: S;
  private readonly namedFields: NamedFieldsByKind;

  constructor({
    outboxRepository,
    churchIdentity,
    schemas,
    namedFields = {},
  }: ChurchNotificationsDependencies<S>) {
    this.outboxRepository = outboxRepository;
    this.churchIdentity = churchIdentity;
    this.schemas = schemas;
    this.namedFields = namedFields;
  }

  async enqueue<K extends keyof S & string>({
    tx,
    kind,
    to,
    data,
    hold,
    named,
  }: EnqueueNotificationInput<S, K>): Promise<void> {
    const namedPeople = resolveNamedPeople({
      declared: this.namedFields,
      kind,
      named,
    });
    const recipients = new Map(
      to.map((recipient) => [
        `${recipient.churchId}/${recipient.userId}`,
        recipient,
      ]),
    );
    const correlationId = crypto.randomUUID();
    const identities = new Map<string, ChurchIdentitySnapshot>();
    for (const { userId, churchId } of recipients.values()) {
      // Frozen per Church at queue time, inside the change's transaction.
      const identity =
        identities.get(churchId) ??
        (await this.churchIdentity.snapshot({ churchId, tx }));
      identities.set(churchId, identity);
      // Parsed by the kind's own schema, so kind and data agree.
      const schema = this.schemas[kind] as S[K];
      const request: NotificationRequest = {
        kind,
        data: schema.parse({ ...data, ...identity }),
      };
      await this.outboxRepository.enqueueNotification({
        scopeId: churchId,
        payload: { to: { userId, churchId }, ...request },
        correlationId,
        // Held rows wait for their undo window; the drainer claims only due rows.
        scheduledFor: hold ? toDate({ instant: hold.endsAt }) : nowAsDate(),
        undoKey: hold?.undoKey,
        namedPeople,
        tx,
      });
    }
  }
}
