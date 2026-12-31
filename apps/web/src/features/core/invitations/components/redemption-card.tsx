import { appConfig } from '@church/app-config';
import { CalendarClock } from 'lucide-react';
import type { ReactNode } from 'react';
import { FormControlSizeProvider } from '@/components/ui/form-control-size';
import { MD_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';

interface RedemptionCardProps {
  children: ReactNode;
}

/** The full-screen card an invitation is redeemed in when there is no Church shell to show it in. */
export function RedemptionCard({ children }: RedemptionCardProps) {
  const isPhone = !useMediaQuery(MD_MEDIA_QUERY);
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-10">
      <main className="w-full max-w-md space-y-5 rounded-xl border bg-card p-6">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
            <CalendarClock className="size-5" />
          </div>
          <p className="font-semibold text-[1.05rem] tracking-tight">
            {appConfig.appName}
          </p>
        </div>
        <FormControlSizeProvider size={isPhone ? 'touch' : 'default'}>
          {children}
        </FormControlSizeProvider>
      </main>
    </div>
  );
}
