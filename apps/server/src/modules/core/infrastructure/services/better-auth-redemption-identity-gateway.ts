import type { Auth } from '@church/auth';
import { isAPIError } from 'better-auth/api';
import { UserId } from '../../domain/branded-ids/user-id';
import type {
  AcceptChurchInvitationInput,
  AuthForInput,
  CreateRedemptionAccountInput,
  CreateRedemptionAccountOutput,
  IsEmailRegisteredInput,
  RedemptionIdentityGateway,
  RejectChurchInvitationInput,
  SetActiveRedemptionChurchInput,
  VerifyPasswordInput,
} from '../../domain/contracts/infrastructure/redemption-identity-gateway';
import type {
  BetterAuthRedemptionIdentityGatewayInput,
  TransactionAuthFactory,
} from './better-auth-redemption-identity-gateway.types';
import { DrizzleTransactionContext } from '@/shared/infrastructure/repositories/drizzle-transaction-context';

/** Better Auth's answer to a wrong email or password. */
const UNAUTHORIZED = 401;

export class BetterAuthRedemptionIdentityGateway
  implements RedemptionIdentityGateway
{
  private readonly auth: Auth;
  private readonly createTransactionAuth: TransactionAuthFactory;
  /** One transaction-bound instance per open transaction. */
  private readonly transactionAuth = new WeakMap<object, Auth>();

  constructor({
    auth,
    createTransactionAuth,
  }: BetterAuthRedemptionIdentityGatewayInput) {
    this.auth = auth;
    this.createTransactionAuth = createTransactionAuth;
  }

  async createAccount({
    email,
    name,
    password,
    tx,
  }: CreateRedemptionAccountInput): Promise<CreateRedemptionAccountOutput> {
    // Sign-up also opens the session (auto sign-in); an existing User is
    // refused here rather than signed in with the supplied password.
    const { headers, response } = await this.authFor({ tx }).api.signUpEmail({
      body: { email, name, password },
      returnHeaders: true,
    });
    const sessionCookie = headers.get('set-cookie');
    if (!sessionCookie)
      throw new Error('Better Auth did not create a session cookie.');
    return { userId: UserId.from(response.user.id), sessionCookie };
  }

  async acceptChurchInvitation({
    churchInvitationId,
    sessionCookie,
    tx,
  }: AcceptChurchInvitationInput): Promise<void> {
    await this.authFor({ tx }).api.acceptInvitation({
      headers: new Headers({ cookie: sessionCookie }),
      body: { invitationId: churchInvitationId },
    });
  }

  async rejectChurchInvitation({
    churchInvitationId,
    sessionCookie,
    tx,
  }: RejectChurchInvitationInput): Promise<void> {
    await this.authFor({ tx }).api.rejectInvitation({
      headers: new Headers({ cookie: sessionCookie }),
      body: { invitationId: churchInvitationId },
    });
  }

  async setActiveChurch({
    churchId,
    sessionCookie,
    tx,
  }: SetActiveRedemptionChurchInput): Promise<void> {
    await this.authFor({ tx }).api.setActiveOrganization({
      headers: new Headers({ cookie: sessionCookie }),
      body: { organizationId: churchId },
    });
  }

  async isEmailRegistered({ email }: IsEmailRegisteredInput): Promise<boolean> {
    const context = await this.auth.$context;
    const found = await context.internalAdapter.findUserByEmail(email);
    return Boolean(found);
  }

  async verifyPassword({
    email,
    password,
  }: VerifyPasswordInput): Promise<boolean> {
    // Spec §8.7 layer 3: prove the password server-side without leaving a new
    // session behind. Sign-in is the only credential check Better Auth has,
    // and with database sessions it persists a session row on success, so a
    // successful check signs that session straight back out.
    const cookie = await this.signIn({ email, password });
    if (cookie === null) return false;
    await this.auth.api.signOut({ headers: new Headers({ cookie }) });
    return true;
  }

  async signIn({
    email,
    password,
  }: VerifyPasswordInput): Promise<string | null> {
    // The server API, not the HTTP handler: the handler's limiter has no
    // client IP here, so every person's check would share one bucket (#1589).
    try {
      const { headers } = await this.auth.api.signInEmail({
        body: { email, password },
        returnHeaders: true,
      });
      return headers.get('set-cookie');
    } catch (error) {
      if (isAPIError(error) && error.statusCode === UNAUTHORIZED) return null;
      throw error;
    }
  }

  private authFor({ tx }: AuthForInput): Auth {
    if (!(tx instanceof DrizzleTransactionContext)) return this.auth;
    const existing = this.transactionAuth.get(tx.tx);
    if (existing) return existing;
    const bound = this.createTransactionAuth({ database: tx.tx });
    this.transactionAuth.set(tx.tx, bound);
    return bound;
  }
}
