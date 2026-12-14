import type {
  EmailPreparer,
  PreparedEmail,
  PrepareEmailInput,
  TemplateEmailPreparerOptions,
} from '../../domain/contracts/infrastructure/email-sender';
import type { PlatformBranding } from '../../domain/contracts/infrastructure/email-templates';
import { prepareEmail } from './email-templates';

/** Renders a payload with the app's templates, from one sender address. */
export class TemplateEmailPreparer implements EmailPreparer {
  private readonly from: string;
  private readonly appName: string;
  private readonly platform: PlatformBranding | undefined;

  constructor({ from, appName, platform }: TemplateEmailPreparerOptions) {
    this.from = from;
    this.appName = appName;
    this.platform = platform;
  }

  prepare({ payload, locale }: PrepareEmailInput): PreparedEmail {
    return prepareEmail({
      payload,
      locale,
      from: this.from,
      appName: this.appName,
      platform: this.platform,
    });
  }
}
