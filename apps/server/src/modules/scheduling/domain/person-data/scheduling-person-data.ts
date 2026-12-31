import { SCHEDULING_MODULE } from '../scheduling-module';
import type { PersonDataDeclaration } from '@/modules/core/domain/person-data/person-data-declaration';

/**
 * Volunteer Scheduling's tables (`packages/db/src/schema/scheduling/`), marked
 * as spec #1545 section 2 recommends (W1, W4, W6). Every one goes once the
 * Module has been off for the retention period (spec #1555, decision 12).
 */
export const SCHEDULING_PERSON_DATA: PersonDataDeclaration = {
  module: SCHEDULING_MODULE,
  tables: [
    // Past and withdrawn Assignments stay without the Volunteer; reasons others typed stay (W4).
    {
      table: 'assignment',
      mark: 'anonymise',
      retention: 'delete',
      columns: {
        anonymise: ['volunteer_id', 'assigned_by'],
        stays: ['reason'],
      },
    },
    {
      table: 'assignment_audit',
      mark: 'log',
      retention: 'delete',
      columns: {
        log: ['actor_id', 'actor_name'],
        stays: ['reason', 'correlation_id'],
      },
    },
    // Who applied a proposal, and that person's Volunteer IDs in its JSON.
    {
      table: 'assignment_proposal_application',
      mark: 'anonymise',
      retention: 'delete',
      columns: {
        anonymise: ['applied_by', 'additions'],
        stays: ['review_token'],
      },
    },
    // Availability checks, unavailable Shifts and last-told snapshots go.
    {
      table: 'availability_check',
      mark: 'delete',
      retention: 'delete',
      columns: { delete: ['ministry_membership_id'] },
    },
    { table: 'unavailable_shift', mark: 'delete', retention: 'delete' },
    {
      table: 'schedule_last_told',
      mark: 'delete',
      retention: 'delete',
      columns: { delete: ['volunteer_id', 'assignments'] },
    },
    // W6: requests they raised go with reason and undo data. On others' requests
    // they lose their part, the undo data that would put them back included; the
    // leader's own message stays without its author.
    {
      table: 'swap_request',
      mark: 'delete',
      retention: 'delete',
      columns: {
        delete: ['raised_by', 'note'],
        anonymise: [
          'closed_by',
          'looking_by',
          'replacement_volunteer_id',
          'cover_restore',
        ],
        stays: ['status', 'reply', 'placed_message'],
      },
    },
    { table: 'availability_ask', mark: 'stays', retention: 'delete' },
    { table: 'event_group', mark: 'stays', retention: 'delete' },
    { table: 'event_group_template', mark: 'stays', retention: 'delete' },
    { table: 'ministry_participation', mark: 'stays', retention: 'delete' },
    {
      table: 'ministry_scheduling_settings',
      mark: 'stays',
      retention: 'delete',
    },
    { table: 'shift', mark: 'stays', retention: 'delete' },
    { table: 'shift_requirement', mark: 'stays', retention: 'delete' },
    {
      table: 'usual_setup',
      mark: 'stays',
      retention: 'delete',
      columns: { stays: ['shift_split', 'headcounts'] },
    },
  ],
};
