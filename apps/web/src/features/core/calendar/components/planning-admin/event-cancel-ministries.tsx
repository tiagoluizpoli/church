import '@/components/dialog-list-fade.css';
import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { pluralMessage } from '@/shared/utils/plural';

/** Named in the sentence before the rest become a count. */
const NAMED = 3;

interface EventCancelMinistriesProps {
  /** The Ministries the told Volunteers serve in, in the server's order. */
  names: string[];
  volunteerCount: number;
}

/** "Eles servem em A, B e C."; past three, the rest open as a list. */
export function EventCancelMinistries({
  names,
  volunteerCount,
}: EventCancelMinistriesProps) {
  const [showAll, setShowAll] = useState(false);
  const hasMore = names.length > NAMED;
  const rest = names.length - NAMED;
  const items = !hasMore
    ? names
    : showAll
      ? [m.event_cancel_ministries_count({ count: names.length })]
      : [
          ...names.slice(0, NAMED),
          pluralMessage({
            count: rest,
            one: () => m.event_cancel_more_ministries_one(),
            other: () => m.event_cancel_more_ministries_other({ count: rest }),
          }),
        ];
  const ministries = new Intl.ListFormat(getLocale(), {
    type: 'conjunction',
  }).format(items);

  return (
    <>
      <span className="break-words">
        {pluralMessage({
          count: volunteerCount,
          one: () => m.event_cancel_serves_one({ ministries }),
          other: () => m.event_cancel_serves_other({ ministries }),
        })}
      </span>
      {hasMore ? (
        <>
          {' '}
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 align-baseline text-sm max-md:min-h-11"
            aria-expanded={showAll}
            onClick={() => setShowAll((shown) => !shown)}
          >
            {showAll
              ? m.event_cancel_ministries_fewer()
              : m.event_cancel_ministries_all()}
          </Button>
        </>
      ) : null}
      {hasMore && showAll ? (
        <ul className="dialog-list-fade my-2 list-disc space-y-1 break-words ps-5 md:max-h-40 md:overflow-y-auto">
          {names.map((name, index) => (
            // Two Ministries may share a name; the order is stable.
            <li key={index}>{name}</li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
