import type {
  EmailPreparer,
  PreparedEmail,
  PrepareEmailInput,
  TemplateEmailPreparerOptions,
} from '../../domain/contracts/infrastructure/email-sender';
import type {
  ModuleEmailTemplates,
  PlatformBranding,
} from '../../domain/contracts/infrastructure/email-templates';
import { prepareEmail } from './email-templates';

/** Renders a payload with every Module's templates, from one sender address. */
export class TemplateEmailPreparer implements EmailPreparer {
  private readonly from: string;
  private readonly appName: string;
  private readonly platform: PlatformBranding | undefined;
  private readonly templates: readonly ModuleEmailTemplates[];

  constructor({
    from,
    appName,
    platform,
    templates,
  }: TemplateEmailPreparerOptions) {
    this.from = from;
    this.appName = appName;
    this.platform = platform;
    this.templates = templates;
  }

  prepare({ payload, locale }: PrepareEmailInput): PreparedEmail {
    return prepareEmail({
      payload,
      templates: this.templates,
      locale,
      from: this.from,
      appName: this.appName,
      platform: this.platform,
    });
  }
}
