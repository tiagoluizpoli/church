import { describe, expectTypeOf, it } from 'vitest';
import type {
  CallerAccess,
  CallerRecords,
  HeldPermission,
} from '@/shared/hooks/caller-access.types';

describe('the caller access types', () => {
  it('give a record to every permission sent with conditions, and to no other', () => {
    expectTypeOf<keyof CallerRecords>().toEqualTypeOf<HeldPermission>();
  });
});

/** An answer about one record, as the server's `canResend` and its kind are. */
type RecordAnswer = boolean;

// Never run: each line must fail typecheck, or the directive itself does.
export function refusedQuestions(access: CallerAccess): RecordAnswer[] {
  return [
    // An "anywhere" answer used as an answer about one record.
    // @ts-expect-error
    access.heldAnywhere({ permission: 'core:invitations.change' }),
    // A record question without a record.
    // @ts-expect-error
    access.can({ permission: 'core:ministries.change' }),
    // A record question for an own permission.
    access.can({
      // @ts-expect-error
      permission: 'scheduling:own-schedule.view',
      record: { churchId: 'church' },
    }),
    // A permission nobody declares.
    // @ts-expect-error
    Boolean(access.heldAnywhere({ permission: 'core:church-settings.views' })),
  ];
}
