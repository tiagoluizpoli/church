import type { AppConfig } from '@church/app-config';
import type { IOutboxDrainer } from '@lunalabs/notifications';
import type { LocaleSettings } from '../fastify/setup.types';
import type { IElapsedCycleResolver } from '@/modules/core/domain/contracts/application/elapsed-cycle-resolver';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';

export interface CompositionRoot {
  controllers: FastifyController[];
  outboxDrainer: IOutboxDrainer;
  elapsedCycleResolver: IElapsedCycleResolver;
  locale: LocaleSettings;
  errorReportTunnel: AppConfig['errorReportTunnel'];
  /** The one reporter: the request error handler and the outbox share it. */
  errorReporter: ErrorReporter;
}
