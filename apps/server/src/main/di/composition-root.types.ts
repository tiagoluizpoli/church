import type { AppConfig } from '@church/app-config';
import type { IOutboxDrainer } from '@lunalabs/notifications';
import type { ITimedWorkRunner } from '@lunalabs/timed-work';
import type { LocaleSettings } from '../fastify/setup.types';
import type { IElapsedCycleResolver } from '@/modules/core/domain/contracts/application/elapsed-cycle-resolver';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';

export interface CompositionRoot {
  controllers: FastifyController[];
  outboxDrainer: IOutboxDrainer;
  elapsedCycleResolver: IElapsedCycleResolver;
  timedWork: TimedWorkWiring;
  locale: LocaleSettings;
  errorReportTunnel: AppConfig['errorReportTunnel'];
  /** The one reporter: the request error handler and the outbox share it. */
  errorReporter: ErrorReporter;
  /** The error handler's session re-check, for a request whose account went. */
  sessionGateway: Pick<SessionGateway, 'lookup'>;
}

/** Timed work's runner and how often its loop looks for due jobs. */
export interface TimedWorkWiring {
  runner: ITimedWorkRunner;
  pollIntervalMs: number;
}
