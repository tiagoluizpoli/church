import { AuthorityGuard } from '../../api/auth/authority-guard';
import { DbActiveChurchResolver } from '../../application/db-active-church-resolver';
import { DbAuthorityManager } from '../../application/db-authority-manager';
import { DrizzleAuthorityActorResolver } from '../../infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '../../infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleSchedulingScopeResolver } from '../../infrastructure/auth/drizzle-scheduling-scope-resolver';
import type { Auth, BuildAuthInput } from './build-auth.types';

export function buildAuth({
  database,
  repositories: { ministryRepository, churchRepository, unitOfWork },
  overrides,
}: BuildAuthInput): Auth {
  const scopeRepository =
    overrides.scopeRepository ??
    new DrizzleSchedulingScopeResolver({ db: database });
  const authorityActorRepository =
    overrides.authorityActorRepository ??
    new DrizzleAuthorityActorResolver({ db: database });
  const churchMembershipRepository =
    overrides.churchMembershipRepository ??
    new DrizzleChurchMembershipRepository({ db: database });
  const authorityManager =
    overrides.authorityManager ??
    new DbAuthorityManager({
      actorRepository: authorityActorRepository,
      scopeRepository,
      ministryRepository,
    });
  const authorityGuard =
    overrides.authorityGuard ??
    new AuthorityGuard({ manager: authorityManager });
  const activeChurchResolver =
    overrides.activeChurchResolver ??
    new DbActiveChurchResolver({
      actorRepository: authorityActorRepository,
      membershipRepository: churchMembershipRepository,
      churchRepository,
      unitOfWork,
    });

  return {
    scopeRepository,
    authorityActorRepository,
    churchMembershipRepository,
    authorityManager,
    authorityGuard,
    activeChurchResolver,
  };
}
