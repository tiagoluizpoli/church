import type { Auth, BuildAuthInput } from './build-auth.types';
import { permissionCatalog } from './permission-catalog';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { DbActiveChurchResolver } from '@/modules/core/application/db-active-church-resolver';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';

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
      permissionCatalog,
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
// timing probe for #1782; never merged
