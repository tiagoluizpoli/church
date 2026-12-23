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
import { and, asc, eq, inArray, lte, notExists, or, sql } from 'drizzle-orm';
import type {
  DeleteSchedulingDataInput,
  SchedulingRetentionChurchInput,
  SchedulingRetentionRepository,
} from '../../domain/contracts/infrastructure/scheduling-retention.repository';
import type { DrizzleSchedulingRetentionRepositoryInput } from './drizzle-scheduling-retention.repository.types';
import type { ModuleDataDeletionRows } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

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

    // 10: the Shifts of Events that have ended, cancelled or not, and of
    // every Event of a Draft Cycle. The others stay: the shells.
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
          or(lte(event.end, deletedAt), eq(cycle.state, 'draft')),
        ),
      );
    const shifts = await db
      .delete(shift)
      .where(
        and(
          eq(shift.churchId, churchId),
          inArray(shift.participationId, goneShiftParticipations),
        ),
      )
      .returning({ id: shift.id });
    steps.push(['shift', shifts.length]);

    // 11: the participations of Events that have ended go; the others are
    // shells, back at the first stage, each one written.
    // list-order: a subquery's set, never returned
    const endedEvents = db
      .select({ id: event.id })
      .from(event)
      .where(and(eq(event.churchId, churchId), lte(event.end, deletedAt)));
    const goneParticipations = await db
      .delete(ministryParticipation)
      .where(
        and(
          eq(ministryParticipation.churchId, churchId),
          inArray(ministryParticipation.eventId, endedEvents),
        ),
      )
      .returning({ id: ministryParticipation.id });
    steps.push(['ministry_participation_deleted', goneParticipations.length]);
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
