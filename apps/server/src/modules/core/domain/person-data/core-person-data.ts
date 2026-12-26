import type { PersonDataDeclaration } from './person-data-declaration';

/**
 * Core's tables (`packages/db/src/schema/core/`), marked as spec #1545
 * section 2 recommends (W1 to W5). An answer the owner gives the other way
 * corrects the mark here.
 */
export const CORE_PERSON_DATA: PersonDataDeclaration = {
  module: 'core',
  tables: [
    // The Person, signing in and resetting a password (found by the User ID it holds).
    { table: 'user', mark: 'delete' },
    {
      table: 'session',
      mark: 'delete',
      columns: {
        delete: ['id', 'token', 'ip_address', 'user_agent', 'user_id'],
      },
    },
    {
      table: 'account',
      mark: 'delete',
      columns: {
        delete: [
          'id',
          'account_id',
          'provider_id',
          'user_id',
          'access_token',
          'refresh_token',
          'id_token',
          'scope',
          'password',
        ],
      },
    },
    { table: 'verification', mark: 'delete' },
    // Church Memberships, Volunteer profiles (retired ones too, W1) and Ministry Memberships.
    {
      table: 'member',
      mark: 'delete',
      columns: { delete: ['id', 'user_id', 'role'] },
    },
    {
      table: 'volunteer',
      mark: 'delete',
      columns: { delete: ['user_id', 'successor_volunteer_id', 'notes'] },
    },
    {
      table: 'ministry_membership',
      mark: 'delete',
      // Who made a direct add: the undo window's actor, another person.
      columns: { delete: ['volunteer_id'], anonymise: ['undo_actor_id'] },
    },
    {
      table: 'ministry_membership_role',
      mark: 'delete',
      columns: { delete: ['ministry_membership_id'] },
    },
    {
      table: 'ministry_membership_team',
      mark: 'delete',
      columns: { delete: ['ministry_membership_id'] },
    },
    // W5: moving Church is in the audit; its own row goes.
    {
      table: 'volunteer_transfer',
      mark: 'delete',
      columns: {
        delete: [
          'user_id',
          'source_volunteer_id',
          'destination_volunteer_id',
          'correlation_id',
        ],
      },
    },
    // The logs keep the name for a year; the JSON details lose the person's membership IDs.
    {
      table: 'identity_audit',
      mark: 'log',
      columns: {
        log: ['actor_id', 'actor_name', 'subject_id', 'subject_name'],
        anonymise: ['details'],
        stays: ['reason', 'correlation_id'],
      },
    },
    // The Platform Operator's User can't be deleted (#1545); the reason's help
    // forbids a person's data; the Church is a copy that outlives it (P3).
    {
      table: 'operator_action',
      mark: 'stays',
      columns: {
        stays: ['operator_id', 'church_name', 'reason', 'before', 'after'],
      },
    },
    {
      table: 'security_log',
      mark: 'log',
      columns: {
        log: ['actor_id', 'actor_name'],
        stays: ['correlation_id'],
      },
    },
    // Who asked for a turn-off that waits.
    {
      table: 'church_module',
      mark: 'anonymise',
      columns: { anonymise: ['off_requested_by_id'], stays: ['module'] },
    },
    // Sent by them: still valid. Sent to them: email erased (W3). Who acted on one.
    {
      table: 'invitation',
      mark: 'anonymise',
      columns: {
        anonymise: [
          'email',
          'inviter_id',
          'accepted_by_id',
          'declined_by_id',
          'canceled_by_id',
        ],
        stays: ['id', 'role', 'status', 'offered_access_role'],
      },
    },
    {
      table: 'ministry_invitation',
      mark: 'anonymise',
      columns: {
        anonymise: ['invitee_user_id', 'inviter_id', 'canceled_by_id'],
        stays: ['church_invitation_id'],
      },
    },
    // A redeemed code's stored result holds the email.
    {
      table: 'invitation_verification_code',
      mark: 'anonymise',
      columns: { delete: ['redemption_outcome'] },
    },
    // No Person; the Church's contacts, address and legal data stay (W4).
    {
      table: 'church',
      mark: 'stays',
      columns: { stays: ['settings'] },
    },
    { table: 'church_address', mark: 'stays' },
    { table: 'church_contact', mark: 'stays' },
    { table: 'church_contact_group', mark: 'stays' },
    { table: 'church_legal_profile', mark: 'stays' },
    { table: 'church_slug_history', mark: 'stays' },
    { table: 'church_social_link', mark: 'stays' },
    { table: 'organization', mark: 'stays' },
    { table: 'ministry', mark: 'stays' },
    { table: 'team', mark: 'stays' },
    { table: 'role', mark: 'stays' },
    { table: 'sector', mark: 'stays' },
    { table: 'ministry_invitation_role', mark: 'stays' },
    { table: 'cycle', mark: 'stays' },
    { table: 'event', mark: 'stays' },
    { table: 'event_time_block', mark: 'stays' },
    { table: 'event_time_block_move', mark: 'stays' },
    {
      table: 'event_template',
      mark: 'stays',
      columns: { stays: ['recurrence'] },
    },
    { table: 'template_precedence', mark: 'stays' },
    { table: 'template_time_block', mark: 'stays' },
    { table: 'actually_serves', mark: 'stays' },
    { table: 'usually_serves', mark: 'stays' },
    { table: 'todo', mark: 'stays' },
  ],
};
