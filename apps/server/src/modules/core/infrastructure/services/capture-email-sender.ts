import { CaptureEmailTransport, type SendEmailResult } from '@lunalabs/email';
import type {
  CaptureEmailSenderOptions,
  ChainedInvitationEmail,
  ChurchBootstrapInvitationEmail,
  EmailPayload,
  MinistryInvitationEmail,
  PreparedEmail,
  PreparedEmailDelivery,
  VerificationCodeEmail,
} from '../../domain/contracts/infrastructure/email-sender';
import type {
  LastInvitationLinkForInput,
  LastVerificationCodeForInput,
  VerificationCodeInspector,
} from '../../domain/contracts/infrastructure/verification-code-inspector';
import { PreparingEmailSender } from './preparing-email-sender';
import { TemplateEmailPreparer } from './template-email-preparer';

const CAPTURE_FROM = 'Church <capture@church.test>';

/**
 * Bound in every environment except production so no suite or local run ever
 * dispatches real mail. Records what would have been sent for assertions.
 * Like the provider, a repeated idempotency key is deduplicated: it records
 * nothing new, so a replay is observable as one captured email.
 */
export class CaptureEmailSender
  extends PreparingEmailSender
  implements VerificationCodeInspector
{
  readonly sent: EmailPayload[] = [];
  private readonly capture: CaptureEmailTransport<PreparedEmail>;

  constructor({ appName, platform, templates }: CaptureEmailSenderOptions) {
    const capture = new CaptureEmailTransport<PreparedEmail>();
    super({
      preparer: new TemplateEmailPreparer({
        from: CAPTURE_FROM,
        appName,
        platform,
        templates,
      }),
      transport: capture,
    });
    this.capture = capture;
  }

  get delivered(): PreparedEmail[] {
    return this.capture.delivered;
  }

  override async deliver(
    input: PreparedEmailDelivery,
  ): Promise<SendEmailResult> {
    const recorded = this.capture.delivered.length;
    const result = await super.deliver(input);
    if (this.capture.delivered.length > recorded) {
      this.sent.push(input.email.payload);
    }
    return result;
  }

  /** Most recent verification code sent to `to`, if any — the one non-prod
   * hook an E2E run has for a code otherwise only ever hashed at rest. */
  lastVerificationCodeFor({
    to,
  }: LastVerificationCodeForInput): string | undefined {
    const matches = this.sent.filter(
      (payload): payload is VerificationCodeEmail =>
        payload.kind === 'invitation.verification-code' && payload.to === to,
    );
    return matches.at(-1)?.code;
  }

  /** The joining link of the latest invitation email (T1 or N1) sent to `to`, if any. */
  lastInvitationLinkFor({
    to,
  }: LastInvitationLinkForInput): string | undefined {
    const invitations = this.sent.filter(
      (
        payload,
      ): payload is
        | ChainedInvitationEmail
        | ChurchBootstrapInvitationEmail
        | MinistryInvitationEmail =>
        (payload.kind === 'invitation.chained' ||
          payload.kind === 'invitation.church-bootstrap' ||
          payload.kind === 'invitation.ministry') &&
        payload.to === to,
    );
    return invitations.at(-1)?.redemptionUrl;
  }
}
