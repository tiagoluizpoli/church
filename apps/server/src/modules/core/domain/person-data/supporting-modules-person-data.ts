import type { PersonDataDeclaration } from './person-data-declaration';

/*
 * The Supporting Modules' tables, each in its folder under
 * `packages/db/src/schema/`. Their code in this app is filed under Core, as
 * their repositories are, because a Supporting Module knows no Church (ADR-0028).
 */

/** Their own Notifications go; other people's that name them lose the name and their words (W2). */
export const NOTIFICATIONS_PERSON_DATA: PersonDataDeclaration = {
  module: 'notifications',
  tables: [
    {
      table: 'notification',
      mark: 'delete',
      columns: {
        delete: ['user_id', 'kind'],
        anonymise: ['data', 'named_people'],
      },
    },
    // Messages addressed to them go; stored emails that name them are cleaned (W2).
    {
      table: 'outbox_message',
      mark: 'delete',
      columns: {
        anonymise: ['payload', 'email_request', 'named_people'],
        stays: [
          'email_delivery_mode',
          'email_confirmed_destinations',
          'channel_outcomes',
        ],
      },
    },
  ],
};

export const EMAIL_PERSON_DATA: PersonDataDeclaration = {
  module: 'email',
  tables: [
    {
      table: 'runtime_configuration',
      mark: 'stays',
      columns: { stays: ['value'] },
    },
  ],
};

/** Access Role grants go; an Ownership Transfer loses who asked and who received (W5). */
export const PERMISSIONS_PERSON_DATA: PersonDataDeclaration = {
  module: 'permissions',
  tables: [
    {
      table: 'access_grant',
      mark: 'delete',
      columns: { delete: ['user_id', 'role'] },
    },
    {
      table: 'ownership_transfer',
      mark: 'anonymise',
      columns: { anonymise: ['requested_by_id', 'receiver_id'] },
    },
  ],
};

export const TIMED_WORK_PERSON_DATA: PersonDataDeclaration = {
  module: 'timed-work',
  tables: [{ table: 'timed_job', mark: 'stays' }],
};
