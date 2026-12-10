import type { useRouter } from '@tanstack/react-router';

export interface RetryRouteInput {
  router: ReturnType<typeof useRouter>;
}

export interface ErrorFallbackProps {
  error: Error;
  fullScreen: boolean;
}

export interface ReconnectingFallbackProps {
  error: Error;
}
