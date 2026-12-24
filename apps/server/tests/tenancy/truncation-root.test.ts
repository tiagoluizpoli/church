import {
  account,
  actuallyServes,
  addChurchMember,
  assignment,
  assignmentAudit,
  assignmentProposalApplication,
  availabilityAsk,
  availabilityCheck,
  bill,
  billedMonth,
  billingProfile,
  billLine,
  charge,
  churchAddress,
  churchContact,
  churchContactGroup,
  churchLegalProfile,
  churchModule,
  churchSlugHistory,
  churchSocialLink,
  courtesyPeriod,
  createChurch,
  cycle,
  debtReminder,
  event,
  eventGroup,
  eventGroupTemplate,
  eventTemplate,
  eventTimeBlock,
  eventTimeBlockMove,
  fakeProviderAuthorization,
  fakeProviderCharge,
  fakeProviderCustomer,
  fakeProviderEvent,
  fakeProviderInvoice,
  graceTimeline,
  identityAudit,
  invitation,
  invitationVerificationCode,
  memberCount,
  ministry,
  ministryInvitation,
  ministryInvitationRole,
  ministryMembership,
  ministryMembershipRole,
  ministryMembershipTeam,
  ministryParticipation,
  ministrySchedulingSettings,
  moduleTrial,
  notification,
  outboxMessage,
  ownershipTransfer,
  paymentHint,
  paymentHistory,
  pixAutomaticAuthorization,
  priceTable,
  providerCleanUp,
  providerCustomer,
  role,
  runtimeConfiguration,
  scheduleLastTold,
  sector,
  securityLog,
  serviceInvoice,
  session,
  shift,
  shiftRequirement,
  swapRequest,
  team,
  templatePrecedence,
  templateTimeBlock,
  termsAcceptance,
  termsNotice,
  termsVersion,
  timedJob,
  todo,
  unavailableShift,
  user,
  usuallyServes,
  usualSetup,
  verification,
  volunteer,
  volunteerTransfer,
} from '@church/db';
import { parseInstant } from '@lunalabs/time';
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { DrizzleOperatorActionRepository } from '@/modules/core/infrastructure/repositories/drizzle-operator-action.repository';
import {
  asTxContext,
  DrizzleTransactionContext,
} from '@/shared/infrastructure/repositories/drizzle-transaction-context';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';

/**
 * `truncateAll` roots at `organization` and `user`. Rooting it at `church`
 * instead — the obvious choice while `church` still owned Church identity —
 * now leaves `organization`, `member` and `invitation` standing, and that debris
 * does not fail here: it fails later, as an unexplained authorization result in
 * some other spec.
 *
 * So this fixture writes a row into every table the truncation is expected to
 * reach, and the assertions are driven off `information_schema` rather than a
 * hand-kept list. A table added to the schema and not covered here fails this
 * test, which is the point.
 */

const IDS = {
  church: 'aaaaaaa1-0000-4000-8000-000000000001',
  user: 'truncation-root-user',
  otherUser: 'truncation-root-other-user',
  ministry: 'aaaaaaa1-0000-4000-8000-000000000002',
  team: 'aaaaaaa1-0000-4000-8000-000000000003',
  role: 'aaaaaaa1-0000-4000-8000-000000000004',
  volunteer: 'aaaaaaa1-0000-4000-8000-000000000005',
  membership: 'aaaaaaa1-0000-4000-8000-000000000006',
  cycle: 'aaaaaaa1-0000-4000-8000-000000000007',
  eventTemplate: 'aaaaaaa1-0000-4000-8000-000000000008',
  templateTimeBlock: 'aaaaaaa1-0000-4000-8000-000000000009',
  /** Sorts after `eventTemplate`: a precedence pair is stored as (A < B). */
  otherEventTemplate: 'aaaaaaa1-0000-4000-8000-0000000000f8',
  event: 'aaaaaaa1-0000-4000-8000-00000000000a',
  eventTimeBlock: 'aaaaaaa1-0000-4000-8000-00000000000b',
  participation: 'aaaaaaa1-0000-4000-8000-00000000000c',
  shift: 'aaaaaaa1-0000-4000-8000-00000000000d',
  assignment: 'aaaaaaa1-0000-4000-8000-00000000000e',
  availabilityCheck: 'aaaaaaa1-0000-4000-8000-00000000000f',
  ministryInvitation: 'aaaaaaa1-0000-4000-8000-000000000010',
  outboxMessage: 'aaaaaaa1-0000-4000-8000-000000000011',
  sector: 'aaaaaaa1-0000-4000-8000-000000000012',
  eventGroup: 'aaaaaaa1-0000-4000-8000-000000000013',
  fakeProviderCustomer: 'aaaaaaa1-0000-4000-8000-000000000014',
  fakeProviderCharge: 'aaaaaaa1-0000-4000-8000-000000000015',
  bill: 'aaaaaaa1-0000-4000-8000-000000000016',
  charge: 'aaaaaaa1-0000-4000-8000-000000000017',
  fakeProviderAuthorization: 'aaaaaaa1-0000-4000-8000-000000000018',
} as const;

interface TableRowCount {
  table: string;
  count: number;
}

type TableNameRow = Record<string, unknown> & {
  tableName: string;
};

type RowCountRow = Record<string, unknown> & {
  rowCount: string;
};

async function listPublicTables(): Promise<string[]> {
  const result = await testDb.execute<TableNameRow>(sql`
    SELECT table_name AS "tableName"
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  return result.rows.map((row) => row.tableName);
}

async function countRows(tables: string[]): Promise<TableRowCount[]> {
  const counts: TableRowCount[] = [];
  for (const table of tables) {
    const result = await testDb.execute<RowCountRow>(
      sql`SELECT count(*)::text AS "rowCount" FROM ${sql.identifier(table)}`,
    );
    counts.push({ table, count: Number(result.rows[0]?.rowCount ?? '0') });
  }
  return counts;
}

/** One row in every table the truncation must reach. */
async function seedEveryTenantedTable(): Promise<void> {
  await createChurch({
    db: testDb,
    id: IDS.church,
    name: 'Truncation Root Church',
    slug: 'truncation-root-church',
  });
  await testDb
    .insert(churchSlugHistory)
    .values({ slug: 'truncation-root-former', churchId: IDS.church });

  await testDb.insert(user).values({
    id: IDS.user,
    name: 'Truncation Root User',
    email: 'truncation-root@test.com',
    emailVerified: true,
  });
  await testDb.insert(user).values({
    id: IDS.otherUser,
    name: 'Truncation Root User',
    email: 'truncation-root-other@test.com',
    emailVerified: true,
  });

  await addChurchMember({
    db: testDb,
    churchId: IDS.church,
    userId: IDS.user,
    accessLevel: 'admin',
  });

  await testDb.insert(invitation).values({
    id: 'truncation-root-invitation',
    organizationId: IDS.church,
    email: 'invited@test.com',
    betterAuthRole: 'member',
    status: 'pending',
    expiresAt: new Date('2030-01-01T00:00:00Z'),
    inviterId: IDS.user,
  });

  await testDb.insert(session).values({
    id: 'truncation-root-session',
    token: 'truncation-root-token',
    userId: IDS.user,
    activeOrganizationId: IDS.church,
    expiresAt: new Date('2030-01-01T00:00:00Z'),
    updatedAt: new Date(),
  });

  await testDb.insert(account).values({
    id: 'truncation-root-account',
    accountId: IDS.user,
    providerId: 'credential',
    userId: IDS.user,
    updatedAt: new Date(),
  });

  await testDb.insert(verification).values({
    id: 'truncation-root-verification',
    identifier: 'truncation-root@test.com',
    value: 'one-time-token',
    expiresAt: new Date('2030-01-01T00:00:00Z'),
  });

  await testDb.insert(todo).values({ text: 'Truncation root todo' });
  await testDb.insert(churchAddress).values({
    churchId: IDS.church,
    street: 'Rua das Flores',
    number: '10',
    bairro: 'Centro',
    city: 'Campinas',
    uf: 'SP',
    isMain: true,
    position: 0,
  });
  const [group] = await testDb
    .insert(churchContactGroup)
    .values({ churchId: IDS.church, name: 'Louvor', position: 0 })
    .returning({ id: churchContactGroup.id });
  await testDb.insert(churchContact).values({
    churchId: IDS.church,
    kind: 'email',
    value: 'contato@test.com',
    groupId: group?.id,
    position: 0,
  });

  await testDb.insert(churchLegalProfile).values({
    churchId: IDS.church,
    legalName: 'Truncation Ltda',
    documentNumber: '11222333000181',
  });

  await testDb.insert(churchSocialLink).values({
    churchId: IDS.church,
    url: 'https://instagram.com/truncation',
    network: 'instagram',
    position: 0,
  });

  await testDb.insert(ministry).values({
    id: IDS.ministry,
    churchId: IDS.church,
    name: 'Truncation Ministry',
  });

  await testDb.insert(team).values({
    id: IDS.team,
    churchId: IDS.church,
    ministryId: IDS.ministry,
    name: 'Truncation Team',
  });

  await testDb.insert(role).values({
    id: IDS.role,
    churchId: IDS.church,
    ministryId: IDS.ministry,
    name: 'Truncation Role',
  });

  await testDb.insert(sector).values({
    id: IDS.sector,
    churchId: IDS.church,
    ministryId: IDS.ministry,
    name: 'Truncation Sector',
  });

  await testDb.insert(volunteer).values({
    id: IDS.volunteer,
    churchId: IDS.church,
    userId: IDS.user,
    status: 'active',
  });

  await testDb.insert(ministryMembership).values({
    id: IDS.membership,
    churchId: IDS.church,
    ministryId: IDS.ministry,
    volunteerId: IDS.volunteer,
  });

  await testDb.insert(ministryMembershipRole).values({
    churchId: IDS.church,
    ministryMembershipId: IDS.membership,
    roleId: IDS.role,
  });

  await testDb.insert(ministryMembershipTeam).values({
    churchId: IDS.church,
    ministryMembershipId: IDS.membership,
    teamId: IDS.team,
  });

  await testDb.insert(ministryInvitation).values({
    id: IDS.ministryInvitation,
    churchId: IDS.church,
    ministryId: IDS.ministry,
    inviteeUserId: IDS.user,
    ministryAccessLevel: 'volunteer',
    inviterId: IDS.user,
    expiresAt: new Date('2030-01-01T00:00:00Z'),
  });

  await testDb.insert(invitationVerificationCode).values({
    churchInvitationId: 'truncation-root-invitation',
    codeHash: 'truncation-root-verification-code-hash',
    expiresAt: new Date('2030-01-01T00:00:00Z'),
    lastSentAt: new Date('2030-01-01T00:00:00Z'),
  });

  await testDb.insert(ministryInvitationRole).values({
    churchId: IDS.church,
    ministryInvitationId: IDS.ministryInvitation,
    roleId: IDS.role,
  });

  await testDb.insert(outboxMessage).values({
    id: IDS.outboxMessage,
    churchId: IDS.church,
    kind: 'invitation.chained',
    payload: { ministryInvitationId: IDS.ministryInvitation },
    scheduledFor: new Date('2030-01-01T00:00:00Z'),
    correlationId: 'truncation-root-correlation',
  });

  await testDb.insert(ownershipTransfer).values({
    churchId: IDS.church,
    requestedById: IDS.user,
    receiverId: IDS.otherUser,
    requestedAt: new Date('2030-01-01T00:00:00Z'),
    effectiveAt: new Date('2030-01-02T00:00:00Z'),
  });

  await testDb.insert(runtimeConfiguration).values({
    code: 'email_delivery_mode',
    value: 'mailpit',
  });

  await testDb.insert(moduleTrial).values({
    churchId: IDS.church,
    module: 'scheduling',
    startedAt: new Date('2026-06-01T12:00:00Z'),
    lastDay: new Date('2026-06-30T00:00:00Z'),
    chargeableFrom: new Date('2026-07-01T00:00:00Z'),
  });

  await testDb.insert(courtesyPeriod).values({
    churchId: IDS.church,
    startedAt: new Date('2026-06-01T12:00:00Z'),
    until: new Date('2026-08-31T00:00:00Z'),
  });

  await testDb.insert(memberCount).values({
    churchId: IDS.church,
    month: new Date('2026-06-01T00:00:00Z'),
    highestCount: 1,
    countedAt: new Date('2026-06-01T12:00:00Z'),
  });

  await testDb.insert(billingProfile).values({
    churchId: IDS.church,
    legalName: 'Igreja Truncada',
    documentType: 'cnpj',
    document: '12ABC34501DE35',
    email: 'tesouraria@truncada.test',
    street: 'Rua Um',
    number: '1',
    bairro: 'Centro',
    city: 'Campinas',
    uf: 'SP',
    cep: '13010001',
    savedAt: new Date('2026-06-01T12:00:00Z'),
  });

  await testDb.insert(churchModule).values({
    churchId: IDS.church,
    module: 'scheduling',
    isOn: true,
    changedAt: new Date('2026-06-01T12:00:00Z'),
  });

  await testDb.insert(termsVersion).values({
    version: '1',
    announcedAt: new Date('2026-01-01T00:00:00Z'),
    effectiveFrom: new Date('2026-01-01T00:00:00Z'),
  });

  await testDb.insert(termsAcceptance).values({
    churchId: IDS.church,
    version: '1',
    acceptedById: IDS.user,
    acceptedAt: new Date('2026-06-01T12:00:00Z'),
  });

  await testDb.insert(termsNotice).values({
    churchId: IDS.church,
    version: '1',
    sentAt: new Date('2026-06-01T12:00:00Z'),
  });

  await testDb.insert(priceTable).values({
    module: 'scheduling',
    memberRange: 1,
    priceReais: 50,
    effectiveFrom: new Date('2030-01-01T00:00:00Z'),
    announcedAt: new Date('2030-01-01T00:00:00Z'),
  });

  await testDb.insert(timedJob).values({
    name: 'truncation-root.job',
    lastSuccessAt: new Date('2030-01-01T00:00:00Z'),
  });

  await testDb.insert(fakeProviderCustomer).values({
    id: IDS.fakeProviderCustomer,
    churchId: IDS.church,
    enabledNotices: [],
  });

  await testDb.insert(fakeProviderCharge).values({
    id: IDS.fakeProviderCharge,
    customerId: IDS.fakeProviderCustomer,
    reference: 'truncation-root-bill',
    amountCents: 500,
    dueDay: new Date('2026-06-10T00:00:00Z'),
    boletoValidUntil: new Date('2027-06-10T00:00:00Z'),
    status: 'payable',
    changedAt: new Date('2026-06-01T12:00:00Z'),
  });

  await testDb.insert(fakeProviderEvent).values({
    chargeId: IDS.fakeProviderCharge,
    type: 'declined',
    createdAt: new Date('2026-06-01T12:00:00Z'),
  });

  await testDb.insert(fakeProviderAuthorization).values({
    id: IDS.fakeProviderAuthorization,
    customerId: IDS.fakeProviderCustomer,
    contractId: IDS.church.replaceAll('-', ''),
    status: 'created',
    firstChargeId: IDS.fakeProviderCharge,
  });

  await testDb.insert(pixAutomaticAuthorization).values({
    churchId: IDS.church,
    provider: 'fake',
    reference: IDS.fakeProviderAuthorization,
    state: 'pending',
    createdAt: new Date('2026-06-01T12:00:00Z'),
  });

  await testDb.insert(cycle).values({
    id: IDS.cycle,
    churchId: IDS.church,
    name: 'Truncation cycle',
    startDate: new Date('2026-06-01T00:00:00Z'),
    endDate: new Date('2026-07-01T00:00:00Z'),
  });

  await testDb.insert(eventTemplate).values({
    id: IDS.eventTemplate,
    churchId: IDS.church,
    name: 'Truncation template',
    recurrence: { kind: 'weekly', weekdays: [0] },
  });

  await testDb.insert(eventTemplate).values({
    id: IDS.otherEventTemplate,
    churchId: IDS.church,
    name: 'Truncation monthly template',
    recurrence: {
      kind: 'monthly',
      entries: [{ kind: 'nthWeekday', ordinal: 1, weekday: 0 }],
    },
  });

  await testDb.insert(templatePrecedence).values({
    churchId: IDS.church,
    templateAId: IDS.eventTemplate,
    templateBId: IDS.otherEventTemplate,
    outcome: 'b_wins',
  });

  await testDb.insert(templateTimeBlock).values({
    id: IDS.templateTimeBlock,
    churchId: IDS.church,
    templateId: IDS.eventTemplate,
    label: 'Morning',
    startTime: '09:00:00',
    endTime: '11:00:00',
    order: 0,
  });

  await testDb.insert(eventGroup).values({
    id: IDS.eventGroup,
    churchId: IDS.church,
    ministryId: IDS.ministry,
    name: 'Truncation group',
    position: 0,
  });

  await testDb.insert(ministrySchedulingSettings).values({
    ministryId: IDS.ministry,
    churchId: IDS.church,
    defaultDirection: 'all_in',
  });

  await testDb.insert(eventGroupTemplate).values({
    churchId: IDS.church,
    ministryId: IDS.ministry,
    groupId: IDS.eventGroup,
    eventTemplateId: IDS.eventTemplate,
    position: 0,
  });

  await testDb.insert(usuallyServes).values({
    churchId: IDS.church,
    ministryId: IDS.ministry,
    templateTimeBlockId: IDS.templateTimeBlock,
    serves: true,
  });
  await testDb.insert(usualSetup).values({
    churchId: IDS.church,
    ministryId: IDS.ministry,
    sourceTemplateTimeBlockId: IDS.templateTimeBlock,
    shiftSplit: { kind: 'equal', count: 1 },
  });

  await testDb.insert(event).values({
    id: IDS.event,
    churchId: IDS.church,
    cycleId: IDS.cycle,
    title: 'Truncation event',
    start: new Date('2026-06-07T09:00:00Z'),
    end: new Date('2026-06-07T11:00:00Z'),
  });

  await testDb.insert(eventTimeBlock).values({
    id: IDS.eventTimeBlock,
    churchId: IDS.church,
    eventId: IDS.event,
    startTime: new Date('2026-06-07T09:00:00Z'),
    endTime: new Date('2026-06-07T11:00:00Z'),
  });

  await testDb.insert(eventTimeBlockMove).values({
    churchId: IDS.church,
    eventTimeBlockId: IDS.eventTimeBlock,
    previousStart: new Date('2026-06-07T08:00:00Z'),
    previousEnd: new Date('2026-06-07T10:00:00Z'),
    newStart: new Date('2026-06-07T09:00:00Z'),
    newEnd: new Date('2026-06-07T11:00:00Z'),
  });

  await testDb.insert(ministryParticipation).values({
    id: IDS.participation,
    churchId: IDS.church,
    ministryId: IDS.ministry,
    eventId: IDS.event,
  });

  await testDb.insert(actuallyServes).values({
    churchId: IDS.church,
    ministryId: IDS.ministry,
    eventTimeBlockId: IDS.eventTimeBlock,
  });

  await testDb.insert(shift).values({
    id: IDS.shift,
    churchId: IDS.church,
    participationId: IDS.participation,
    eventTimeBlockId: IDS.eventTimeBlock,
    startTime: new Date('2026-06-07T09:00:00Z'),
    endTime: new Date('2026-06-07T11:00:00Z'),
  });

  const [requirement] = await testDb
    .insert(shiftRequirement)
    .values({
      churchId: IDS.church,
      participationId: IDS.participation,
      shiftId: IDS.shift,
      sectorId: IDS.sector,
      roleId: IDS.role,
      peopleNeeded: 1,
    })
    .returning({ id: shiftRequirement.id });
  if (!requirement) throw new Error('Requirement seed failed');

  await testDb.insert(assignment).values({
    id: IDS.assignment,
    churchId: IDS.church,
    participationId: IDS.participation,
    shiftId: IDS.shift,
    volunteerId: IDS.volunteer,
    roleId: IDS.role,
    shiftRequirementId: requirement.id,
    status: 'pending',
    assignedBy: IDS.user,
  });

  await testDb.insert(scheduleLastTold).values({
    churchId: IDS.church,
    ministryId: IDS.ministry,
    cycleId: IDS.cycle,
    volunteerId: IDS.volunteer,
    assignments: [{ assignmentId: IDS.assignment, shiftId: IDS.shift }],
  });

  await testDb.insert(assignmentAudit).values({
    churchId: IDS.church,
    assignmentId: IDS.assignment,
    actorId: IDS.user,
    action: 'created',
  });

  await testDb.insert(assignmentProposalApplication).values({
    churchId: IDS.church,
    applicationKey: IDS.assignment,
    cycleId: IDS.cycle,
    ministryId: IDS.ministry,
    reviewToken: 'truncation-root-token',
    additions: [],
    appliedBy: IDS.user,
  });

  await testDb.insert(swapRequest).values({
    churchId: IDS.church,
    assignmentId: IDS.assignment,
    status: 'open',
    raisedBy: IDS.user,
  });

  await testDb.insert(availabilityCheck).values({
    id: IDS.availabilityCheck,
    churchId: IDS.church,
    cycleId: IDS.cycle,
    ministryMembershipId: IDS.membership,
  });

  await testDb.insert(unavailableShift).values({
    churchId: IDS.church,
    availabilityCheckId: IDS.availabilityCheck,
    shiftId: IDS.shift,
  });

  await testDb.insert(availabilityAsk).values({
    churchId: IDS.church,
    ministryId: IDS.ministry,
    cycleId: IDS.cycle,
    askedAt: new Date('2026-06-01T00:00:00Z'),
  });

  await testDb.insert(notification).values({
    userId: IDS.user,
    churchId: IDS.church,
    kind: 'ministry_invitation',
    data: {},
    sourceOutboxId: '00000000-0000-4000-8000-0000000000aa',
  });

  await testDb.insert(identityAudit).values({
    churchId: IDS.church,
    ministryInvitationId: IDS.ministryInvitation,
    actorId: IDS.user,
    action: 'acceptance',
    correlationId: 'truncation-root-identity-audit',
  });

  await testDb.insert(securityLog).values({
    churchId: IDS.church,
    ministryInvitationId: IDS.ministryInvitation,
    actorId: IDS.user,
    event: 'identity_mismatch',
    correlationId: 'truncation-root-security-log',
  });

  await testDb.insert(volunteerTransfer).values({
    userId: IDS.user,
    sourceChurchId: IDS.church,
    destinationChurchId: IDS.church,
    sourceVolunteerId: IDS.volunteer,
    destinationVolunteerId: IDS.volunteer,
    ministryInvitationId: IDS.ministryInvitation,
    withdrawnAssignmentCount: 0,
    endedMembershipCount: 0,
    confirmedAt: new Date('2026-06-07T09:00:00Z'),
    correlationId: 'truncation-root-volunteer-transfer',
  });

  // Append-only: only its repository writes the table, even here.
  await testDb.transaction((tx) =>
    new DrizzleOperatorActionRepository().record({
      at: parseInstant({ value: '2026-06-07T09:00:00.000Z' }),
      operatorId: IDS.user,
      church: { id: IDS.church, name: 'Truncation Root Church' },
      kind: 'church_provisioned',
      reason: 'Truncation root fixture',
      before: {},
      after: { churchId: IDS.church },
      tx: asTxContext(new DrizzleTransactionContext({ tx })),
    }),
  );
  await testDb.insert(bill).values({
    id: IDS.bill,
    churchId: IDS.church,
    month: new Date('2026-06-01T00:00:00Z'),
    issuedAt: new Date('2026-06-01T03:00:00Z'),
    dueOn: new Date('2026-06-10T00:00:00Z'),
    memberCount: 1,
    memberRange: 1,
    memberRangeFrom: 1,
    memberRangeUpTo: 100,
    totalCentavos: 9900,
    churchName: 'Truncation Root Church',
    status: 'unpaid',
  });
  await testDb.insert(billLine).values({
    billId: IDS.bill,
    module: 'scheduling',
    kind: 'full',
    firstDay: new Date('2026-06-01T00:00:00Z'),
    lastDay: new Date('2026-06-30T00:00:00Z'),
    days: 30,
    unitPriceReais: 99,
    amountCentavos: 9900,
  });
  await testDb.insert(billedMonth).values({
    churchId: IDS.church,
    month: new Date('2026-06-01T00:00:00Z'),
    billId: IDS.bill,
    settledAt: new Date('2026-06-01T03:00:00Z'),
  });
  await testDb.insert(charge).values({
    id: IDS.charge,
    billId: IDS.bill,
    provider: 'fake',
    reference: IDS.fakeProviderCharge,
    kind: 'ordinary',
    state: 'paid',
    createdAt: new Date('2026-06-01T03:05:00Z'),
    stateReadAt: new Date('2026-06-01T03:05:00Z'),
  });
  await testDb.insert(paymentHistory).values({
    billId: IDS.bill,
    chargeId: IDS.charge,
    kind: 'paid',
    amountCentavos: 9900,
    happenedOn: new Date('2026-06-05T00:00:00Z'),
    learntAt: new Date('2026-06-05T12:00:00Z'),
  });
  await testDb.insert(providerCustomer).values({
    churchId: IDS.church,
    provider: 'fake',
    reference: IDS.fakeProviderCustomer,
    noticesCheckedAt: new Date('2026-06-01T03:05:00Z'),
  });
  await testDb.insert(paymentHint).values({
    provider: 'fake',
    eventId: 'truncation-root-event',
    type: 'confirmed',
    chargeReference: IDS.fakeProviderCharge,
    churchId: IDS.church,
    receivedAt: new Date('2026-06-05T12:00:00Z'),
  });
  // No foreign key: it outlives the Church whose customer it deletes.
  await testDb.insert(providerCleanUp).values({
    provider: 'fake',
    kind: 'delete-church-customers',
    reference: 'truncation-root-deleted-church',
    requestedAt: new Date('2026-06-06T12:00:00Z'),
  });
  await testDb.insert(serviceInvoice).values({
    billId: IDS.bill,
    provider: 'fake',
    state: 'waiting',
    origin: 'job',
    createdAt: new Date('2026-06-05T12:00:00Z'),
  });
  await testDb.insert(fakeProviderInvoice).values({
    reference: 'truncation-root-invoice',
    customerReference: 'truncation-root-payer',
    amountCents: 9900,
    issuedOn: new Date('2026-06-05T00:00:00Z'),
    state: 'issuing',
    createdAt: new Date('2026-06-05T12:00:00Z'),
  });
  await testDb.insert(graceTimeline).values({
    billId: IDS.bill,
    startsOn: new Date('2026-06-10T00:00:00Z'),
  });
  await testDb.insert(debtReminder).values({
    churchId: IDS.church,
    month: new Date('2026-07-01T00:00:00Z'),
    sentAt: new Date('2026-07-05T12:00:00Z'),
  });
}

describe('truncateAll roots at organization and user', () => {
  let tables: string[] = [];
  let countsAfterSeed: TableRowCount[] = [];
  let countsAfterTruncate: TableRowCount[] = [];

  beforeAll(async () => {
    await truncateAll();
    await seedEveryTenantedTable();

    const allTables = await listPublicTables();
    tables = allTables;

    countsAfterSeed = await countRows(tables);
    await truncateAll();
    countsAfterTruncate = await countRows(tables);
  });

  it('covers every table the truncation is expected to reach', () => {
    const empty = countsAfterSeed
      .filter((row) => row.count === 0)
      .map((row) => row.table);
    expect(empty, 'these tables are not covered by the fixture').toEqual([]);
  });

  it('leaves every one of them empty', () => {
    const surviving = countsAfterTruncate
      .filter((row) => row.count > 0)
      .map((row) => row.table);
    expect(surviving, 'truncation did not reach these tables').toEqual([]);
  });
});
