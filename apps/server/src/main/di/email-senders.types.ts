import type { RuntimeConfigurationRepository } from '@lunalabs/email';
import type { PlatformBranding } from '@/modules/core/domain/contracts/infrastructure/email-templates';
import type { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import type { PreparingEmailSender } from '@/modules/core/infrastructure/services/preparing-email-sender';

export type DevEmailSender = 'smtp' | 'resend' | 'capture';

export type ChurchEnvironment =
  | 'local'
  | 'development'
  | 'staging'
  | 'production';

export interface EmailSenderConfig {
  nodeEnv: 'development' | 'production' | 'test';
  environment: ChurchEnvironment;
  /** Read per email in development and staging only. */
  runtimeConfiguration: RuntimeConfigurationRepository;
  /** Development selection; unset means SMTP. Ignored in test and production. */
  devSender: DevEmailSender | undefined;
  appName: string;
  platform?: PlatformBranding;
  resend: { apiKey: string | undefined; from: string };
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    requireTls?: boolean;
    user?: string;
    password?: string;
    from: string;
  };
}

export interface EmailSenders {
  serverEmailSender: PreparingEmailSender;
  /** Present only when capture is the selected sender. */
  captureEmailSender: CaptureEmailSender | undefined;
}

export type SenderChoice = DevEmailSender | 'delivery-mode';
