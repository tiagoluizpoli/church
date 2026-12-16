import type { AppConfig } from '@church/app-config';
import type { IOutboxDrainer } from '@lunalabs/notifications';
import type { FastifyController } from '../../api/contracts/fastify-controller';
import type { IElapsedCycleResolver } from '../../domain/contracts/application/elapsed-cycle-resolver';
import type { ErrorReporter } from '../../domain/contracts/infrastructure/error-reporter';
import type { LocaleSettings } from '../fastify/setup.types';

export interface CompositionRoot {
  controllers: FastifyController[];
  outboxDrainer: IOutboxDrainer;
  elapsedCycleResolver: IElapsedCycleResolver;
  locale: LocaleSettings;
  errorReportTunnel: AppConfig['errorReportTunnel'];
  /** The one reporter: the request error handler and the outbox share it. */
  errorReporter: ErrorReporter;
}
