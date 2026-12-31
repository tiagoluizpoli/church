import { useQueryClient } from '@tanstack/react-query';
import type { MouseEvent } from 'react';
import type { ShiftLinkInput } from '@/features/scheduling/components/home/my-serving-section.types';
import { fetchAssignmentDetail } from '@/features/scheduling/volunteers/lib/assignment-detail-read';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';
import {
  nameMorphSource,
  SHIFT_PANEL_TRANSITION,
  SHIFT_TITLE_TRANSITION,
} from '@/shared/utils/view-transition-names';

/**
 * Props for a Home link into a shift: the card or row it starts from grows
 * into the shift page header while its title flies into place, and the shift
 * read starts on hover, touch or focus, so the page opens already filled.
 */
export function useShiftLink({ churchId, userId }: HomeSectionProps) {
  const queryClient = useQueryClient();
  return ({ assignmentId, titleRef }: ShiftLinkInput) => {
    const prefetch = () =>
      queryClient.prefetchQuery({
        queryKey: ['assignment-detail', assignmentId],
        queryFn: () =>
          fetchAssignmentDetail({ assignmentId, scope: { churchId, userId } }),
      });
    return {
      viewTransition: true,
      onClick: (event: MouseEvent<HTMLAnchorElement>) => {
        nameMorphSource({
          event,
          name: SHIFT_TITLE_TRANSITION,
          title: titleRef?.current,
        });
        // The next shift's whole card grows into the header; any other link grows from itself.
        const panel = titleRef
          ? event.currentTarget.closest('section')
          : event.currentTarget;
        if (
          panel &&
          event.button === 0 &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey
        )
          panel.style.viewTransitionName = SHIFT_PANEL_TRANSITION;
      },
      onPointerEnter: prefetch,
      onTouchStart: prefetch,
      onFocus: prefetch,
    };
  };
}
