import { createFileRoute, useLocation } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { HomePage } from '@/features/core/home/components/home-page';
import {
  homePrioritySources,
  homeWidgets,
  useServingQuiet,
} from '@/routes/app/_active-church/-home-widgets';
import { type HomeNotice, takeHomeNotice } from '@/shared/utils/home-notice';

export const Route = createFileRoute('/app/_active-church/')({
  component: RouteComponent,
});

const NO_NOTICE: HomeNotice = {};

function RouteComponent() {
  // Each arrival on Home takes the notice left for it, even while Home stays mounted.
  const arrival = useLocation({
    select: (location) => location.state.__TSR_key,
  });
  const [notice, setNotice] = useState(NO_NOTICE);
  useEffect(() => {
    void arrival;
    const left = takeHomeNotice();
    if (left) setNotice(left);
  }, [arrival]);
  return (
    <HomePage
      notice={notice}
      widgets={homeWidgets}
      prioritySources={homePrioritySources}
      useServingQuiet={useServingQuiet}
    />
  );
}
