import {
  assignment,
  assignmentAudit,
  assignmentProposalApplication,
  availabilityAsk,
  availabilityCheck,
  cycle,
  event,
  eventGroup,
  eventGroupTemplate,
  ministry,
  ministryParticipation,
  ministrySchedulingSettings,
  scheduleLastTold,
  shift,
  shiftRequirement,
  swapRequest,
  unavailableShift,
  usualSetup,
} from '@church/db';
import { toDate } from '@lunalabs/time';
import {
  and,
  asc,
  eq,
  getTableName,
  inArray,
  lte,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import type {
  DeleteSchedulingDataInput,
  SchedulingRetentionChurchInput,
  SchedulingRetentionRepository,
} from '../../domain/contracts/infrastructure/scheduling-retention.repository';
import type {
  DrizzleSchedulingRetentionRepositoryInput,
  GoneRowsInput,
} from './drizzle-scheduling-retention.repository.types';
import type { ModuleDataDeletionRows } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** The Shifts of Events that have ended, cancelled or not, and of every Event of a Draft Cycle. */
function goneShifts({ db, churchId, endedBy }: GoneRowsInput) {
  // list-order: a subquery's set, never returned
  const goneShiftParticipations = db
    .select({ id: ministryParticipation.id })
    .from(ministryParticipation)
    .innerJoin(event, eq(event.id, ministryParticipation.eventId))
    .innerJoin(cycle, eq(cycle.id, event.cycleId))
    .where(
      and(
        eq(ministryParticipation.churchId, churchId),
        eq(event.churchId, churchId),
        eq(cycle.churchId, churchId),
        or(lte(event.end, endedBy), eq(cycle.state, 'draft')),
      ),
    );
  return and(
    eq(shift.churchId, churchId),
    inArray(shift.participationId, goneShiftParticipations),
  );
}

/** The participations of Events that have ended. */
function goneParticipations({ db, churchId, endedBy }: GoneRowsInput) {
  // list-order: a subquery's set, never returned
  const endedEvents = db
    .select({ id: event.id })
    .from(event)
    .where(and(eq(event.churchId, churchId), lte(event.end, endedBy)));
  return and(
    eq(ministryParticipation.churchId, churchId),
    inArray(ministryParticipation.eventId, endedEvents),
  );
}

/** The tables a deletion takes every row of the Church from; each one's step has its name. */
const EMPTIED_TABLES = [
  swapRequest,
  assignmentAudit,
  assignmentProposalApplication,
  scheduleLastTold,
  unavailableShift,
  availabilityCheck,
  availabilityAsk,
  assignment,
  shiftRequirement,
  usualSetup,
  eventGroupTemplate,
  eventGroup,
];

/**
 * Scheduling's retention deletion, decision 4's steps 1 to 14. Each statement
 * has the Church in its own WHERE, every table of a join or subquery too.
 * Children go before their parents, so no row goes by a cascade: each step's
 * count is every row that left its table.
 */
export class DrizzleSchedulingRetentionRepository
  implements SchedulingRetentionRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleSchedulingRetentionRepositoryInput) {
    this.db = db;
  }

  async lockSchedules({
    churchId,
    tx,
  }: SchedulingRetentionChurchInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .select({ id: ministryParticipation.id })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(
        and(
          eq(ministryParticipation.churchId, churchId),
          eq(event.churchId, churchId),
        ),
      )
      .orderBy(
        asc(ministryParticipation.ministryId),
        asc(event.cycleId),
        asc(ministryParticipation.id),
      )
      .for('no key update', { of: ministryParticipation });
  }

  async countChurchData({
    churchId,
    at,
    tx,
  }: DeleteSchedulingDataInput): Promise<ModuleDataDeletionRows> {
    const db = getClient({ db: this.db, tx });
    const gone = { db, churchId, endedBy: toDate({ instant: at }) };
    const steps: [string, number][] = [];
    for (const table of EMPTIED_TABLES) {
      const rows = await db.$count(table, eq(table.churchId, churchId));
      steps.push([getTableName(table), rows]);
    }
    const shifts = await db.$count(shift, goneShifts(gone));
    steps.push(['shift', shifts]);
    const deleted = await db.$count(
      ministryParticipation,
      goneParticipations(gone),
    );
    steps.push(['ministry_participation_deleted', deleted]);
    const participations = await db.$count(
      ministryParticipation,
      eq(ministryParticipation.churchId, churchId),
    );
    // The reset runs after the delete, on every one left.
    steps.push(['ministry_participation_reset', participations - deleted]);
    const parts = await db.$count(
      ministrySchedulingSettings,
      eq(ministrySchedulingSettings.churchId, churchId),
    );
    steps.push(['ministry_scheduling_settings_reset', parts]);
    return Object.fromEntries(steps);
  }

  async deleteChurchData({
    churchId,
    at,
    tx,
  }: DeleteSchedulingDataInput): Promise<ModuleDataDeletionRows> {
    const db = getClient({ db: this.db, tx });
    const deletedAt = toDate({ instant: at });
    const steps: [string, number][] = [];

    // 1 to 9: everything that holds a person, a requirement or an ask.
    const swaps = await db
      .delete(swapRequest)
      .where(eq(swapRequest.churchId, churchId))
      .returning({ id: swapRequest.id });
    steps.push(['swap_request', swaps.length]);
    const audits = await db
      .delete(assignmentAudit)
      .where(eq(assignmentAudit.churchId, churchId))
      .returning({ id: assignmentAudit.id });
    steps.push(['assignment_audit', audits.length]);
    const applications = await db
      .delete(assignmentProposalApplication)
      .where(eq(assignmentProposalApplication.churchId, churchId))
      .returning({ key: assignmentProposalApplication.applicationKey });
    steps.push(['assignment_proposal_application', applications.length]);
    const told = await db
      .delete(scheduleLastTold)
      .where(eq(scheduleLastTold.churchId, churchId))
      .returning({ churchId: scheduleLastTold.churchId });
    steps.push(['schedule_last_told', told.length]);
    const unavailable = await db
      .delete(unavailableShift)
      .where(eq(unavailableShift.churchId, churchId))
      .returning({ id: unavailableShift.id });
    steps.push(['unavailable_shift', unavailable.length]);
    const checks = await db
      .delete(availabilityCheck)
      .where(eq(availabilityCheck.churchId, churchId))
      .returning({ id: availabilityCheck.id });
    steps.push(['availability_check', checks.length]);
    const asks = await db
      .delete(availabilityAsk)
      .where(eq(availabilityAsk.churchId, churchId))
      .returning({ id: availabilityAsk.id });
    steps.push(['availability_ask', asks.length]);
    const assignments = await db
      .delete(assignment)
      .where(eq(assignment.churchId, churchId))
      .returning({ id: assignment.id });
    steps.push(['assignment', assignments.length]);
    const requirements = await db
      .delete(shiftRequirement)
      .where(eq(shiftRequirement.churchId, churchId))
      .returning({ id: shiftRequirement.id });
    steps.push(['shift_requirement', requirements.length]);

    // 10: the Shifts of Events that have ended, and of every Event of a Draft
    // Cycle. The others stay: the shells.
    const shifts = await db
      .delete(shift)
      .where(goneShifts({ db, churchId, endedBy: deletedAt }))
      .returning({ id: shift.id });
    steps.push(['shift', shifts.length]);

    // 11: the participations of Events that have ended go; the others are
    // shells, back at the first stage, each one written.
    const deletedParticipations = await db
      .delete(ministryParticipation)
      .where(goneParticipations({ db, churchId, endedBy: deletedAt }))
      .returning({ id: ministryParticipation.id });
    steps.push([
      'ministry_participation_deleted',
      deletedParticipations.length,
    ]);
    const resetParticipations = await db
      .update(ministryParticipation)
      .set({ state: 'preparing', touchedAt: null, updatedAt: deletedAt })
      .where(eq(ministryParticipation.churchId, churchId))
      .returning({ id: ministryParticipation.id });
    steps.push(['ministry_participation_reset', resetParticipations.length]);

    // 12 and 13: the standing rule and the export arrangement.
    const setups = await db
      .delete(usualSetup)
      .where(eq(usualSetup.churchId, churchId))
      .returning({ id: usualSetup.id });
    steps.push(['usual_setup', setups.length]);
    const groupTemplates = await db
      .delete(eventGroupTemplate)
      .where(eq(eventGroupTemplate.churchId, churchId))
      .returning({ id: eventGroupTemplate.id });
    steps.push(['event_group_template', groupTemplates.length]);
    const groups = await db
      .delete(eventGroup)
      .where(eq(eventGroup.churchId, churchId))
      .returning({ id: eventGroup.id });
    steps.push(['event_group', groups.length]);

    // 14: every Ministry's part, archived ones too, back to a new Ministry's,
    // and one written where none is. Only this table: never the part's save,
    // which first updates the Core `ministry` row.
    const resetParts = await db
      .update(ministrySchedulingSettings)
      .set({
        defaultDirection: 'all_out',
        eventGroupCatchAllName: null,
        stopRequestedAt: null,
        prepMinutes: 0,
        wrapUpMinutes: 0,
      })
      .where(eq(ministrySchedulingSettings.churchId, churchId))
      .returning({ ministryId: ministrySchedulingSettings.ministryId });
    steps.push(['ministry_scheduling_settings_reset', resetParts.length]);
    const addedParts = await db
      .insert(ministrySchedulingSettings)
      .select(
        // list-order: rows read into a write
        db
          // Every column in the table's order, as an insert-select needs:
          // a new Ministry's part.
          .select({
            ministryId: ministry.id,
            churchId: ministry.churchId,
            defaultDirection: sql`'all_out'::default_direction`.as(
              'default_direction',
            ),
            eventGroupCatchAllName: sql`null::varchar`.as(
              'event_group_catch_all_name',
            ),
            stopRequestedAt: sql`null::timestamptz`.as('stop_requested_at'),
            prepMinutes: sql`0::smallint`.as('prep_minutes'),
            wrapUpMinutes: sql`0::smallint`.as('wrap_up_minutes'),
          })
          .from(ministry)
          .where(
            and(
              eq(ministry.churchId, churchId),
              notExists(
                // list-order: an existence test, never returned
                db
                  .select({ ministryId: ministrySchedulingSettings.ministryId })
                  .from(ministrySchedulingSettings)
                  .where(
                    and(
                      eq(ministrySchedulingSettings.churchId, churchId),
                      eq(ministrySchedulingSettings.ministryId, ministry.id),
                    ),
                  ),
              ),
            ),
          ),
      )
      // A Ministry created meanwhile wrote its own part: it takes no Church lock.
      .onConflictDoNothing()
      .returning({ ministryId: ministrySchedulingSettings.ministryId });
    steps.push(['ministry_scheduling_settings_added', addedParts.length]);

    return Object.fromEntries(steps);
  }
}
