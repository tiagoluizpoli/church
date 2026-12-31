<!--
## Sync Impact Report
- Version change: 1.12.0 → 1.13.0
- Modified principle: Core Rules — Monorepo Boundaries
- Updated: server and web code is filed by Module, and a file's folder alone decides what it may import (2026-12-17, #1542, #1706, ADR-0024)
- Templates: none reference the rule; docs/agents/backend.md, frontend.md and tooling.md updated

- Version change: 1.11.1 → 1.12.0
- Modified principle: Core Rules — Monorepo Boundaries, Workspace Scope
- Added: reusable packages live in `libs/` (`@lunalabs/*`): copyable unchanged, never import `@church/*` (devDependencies included), database code stays in the app behind the package's interfaces, configuration arrives through constructors; enforced by the boundary guard's `reusable` kind (2026-12-13, #1537, #1657, ADR-0028)
- Templates: none reference the rule; docs/agents/tooling.md (boundary guard) updated

- Version change: 1.11.0 → 1.11.1
- Modified principle: Core Rules — Monorepo Boundaries
- Updated: the building-blocks package is renamed `@lunalabs/building-blocks` and moves to `libs/`; wording only, the rule is unchanged (2026-12-13, #1537, #1656)

- Version change: 1.10.0 → 1.11.0
- Modified principle: Core Rules — Monorepo Boundaries
- Updated: the building-blocks package is renamed from its old "core" name to `@church/building-blocks` ("Core" names only the Core Module) and may hold building blocks only (Entity, BrandedId, errors): no logic, no church ideas (2026-12-13, #1536, #1642)

- Version change: 1.9.0 → 1.10.0
- Added principle: Core Rules — Adopt house components on touch
- Updated: a change that touches existing UI moves what it touches onto the shared components while look and behaviour stay the same; a judgment rule, not a mandate for untouched screens; no lint guard (2026-12-02, #1386, #1389)

- Version change: 1.8.0 → 1.9.0
- Modified principle: Core Rules — Monorepo Boundaries
- Updated: `@church/domain-rules` is an explicit exception: pure domain rules the server and the web must apply identically (Church Slug rule, Social Link network detection), so `@church/app-config` is plain config data again (2026-11-22, #1003)

- Version change: 1.7.1 → 1.8.0
- Modified principle: VII. Explicit Parameter Contracts
- Updated: at most one parameter with no exception for transaction handles, signals or options; interface signatures and function types included; enforced by `bun run validate:named-parameters` in `lint` (ADR 0010, #538, #547)

- Version change: 1.7.0 → 1.7.1
- Modified principle: Core Rules — Shared config package
- Updated: `@church/app-config` may hold its Zod schema (validated once at module load, #434)

- Version change: 1.6.0 → 1.7.0
- Modified principle: Core Rules — Monorepo Boundaries
- Updated: `@church/app-config` is the one allowed application-specific package (plain shared config data, #434)

- Templates requiring updates: None; existing Constitution Check is generic
- Follow-up TODOs: None
-->

# Church Constitution

## Core Principles

### I. Domain-First Architecture
Every feature starts with a clear domain definition and planning. Implementation follows the 
agreed-upon domain models and business logic specified in the `planning/` directory.

### II. Full-Stack Type Safety
End-to-end type safety is non-negotiable. Use Fastify + orval + OpenAPI for API boundaries, Zod for runtime 
validation, and Drizzle for database interactions. Avoid `any` at all costs.

### III. Container-Ready Infrastructure
All infrastructure must be reproducible via Docker Compose. The root `docker-compose.yml` is the
single source of truth for local development dependencies, shared by every worktree.
Production has its own Compose definition.

### IV. Environment Discipline
Environment variables are declared in committed Varlock `.env.schema` files, which serve as
the templates, and validated by the `@church/env` Zod contracts. Values live only in the
generated, ignored root `.env.local` and the machine-shared `church-shared.env`; Varlock alone
loads them. Never commit secrets or package-local value files.

### V. Automated Code Standards
Adhere to Biome for linting and formatting. Lefthook manages pre-commit hooks to ensure every 
commit passes quality gates (linting, conventional commits).

### VI. Maximum Context Specification
When planning or specifying a feature (e.g., via the `speckit.specify` or `speckit.plan` commands), the process MUST begin by locating the feature's `manual-planning/[xxxx]-feature/specifications-list.md` file. The specification and plan must traverse and analyze all related documentation files linked within that list to establish maximum context before proceeding.

### VII. Explicit Parameter Contracts
Application functions, methods, constructors, and call-facing handlers MUST take at most one
parameter, with no exception for transaction handles, signals or options. When they need data, it
arrives through a single object parameter. Interface method signatures and function types are
included. The object shape MUST use a separately declared, descriptively named `interface` or `type`.
Inline object typing is forbidden in modified application code, including parameter declarations,
variable annotations, return annotations, joined record shapes, and type assertions or casts such as
`value as { ... }`. Framework or collection callbacks whose signatures are controlled by an external
API are exempt from the single-parameter requirement, but any additional object typing in modified code
MUST still use a named type. Existing violations encountered in modified code MUST be corrected as part
of the change. Enforced by `bun run validate:named-parameters`, part of `bun run lint`
([ADR 0010](../../docs/adr/0010-mechanical-rules-enforced-by-tooling.md)).

## Technology Stack

| Category | Tool | Purpose |
|---|---|---|
| Runtime | Bun | High-performance JS runtime and package manager |
| Backend | Fastify | Fast and low overhead web framework for the server |
| Frontend | React 19 + Vite | Modern UI development with fast HMR |
| Documentation | Fumadocs (React Router) | Documentation framework |
| Styling | Tailwind CSS v4 | Utility-first styling with high performance |
| Database | Drizzle ORM + PG | Type-safe SQL and schema management |
| Auth | Better Auth | Unified authentication framework |
| API | Fastify + orval | Type-safe HTTP API via OpenAPI contract and generated typed functions |
| Orchestration | Turborepo | High-performance build system for monorepos |

## Core Rules

- **Domain Driven**: Business logic must be separated from framework-specific code.
- **Monorepo Boundaries**: Shared packages (`packages/*`) must only contain generic, non-application-specific code (e.g., `@church/db` for database connection and schema, `@church/env` for env schemas and parsing, `@church/ui` for generic UI primitives). All application-specific server implementation, domain logic, and routes must live inside the server application (`apps/server`, named `@church/server`). Server code is filed by Module (`apps/server/src/modules/<module>/`, with its layers inside), plumbing every Module uses in `src/shared/`, and wiring in `src/main/` and `src/scripts/`; web code in `apps/web/src/features/core/<area>/` and `features/<module>/`. A file's folder alone decides what it may import: paid Module → Core → shared code and libraries, and no web feature imports another (ADR-0022, ADR-0024), enforced by `bun run validate:boundaries`. Client applications must import server API definitions via orval-generated typed functions from `apps/web/src/infrastructure/api/`.
- **Reusable packages** (2026-12-13, #1537, ADR-0028): `libs/*` holds code another project could copy unchanged, scoped `@lunalabs/*`. A `libs/` package never imports `@church/*`, not even as a devDependency; it imports only other `libs/` packages, npm packages and Node built-ins. Code that reads or writes Church's database stays in the app, implementing the package's interfaces. Configuration arrives through constructors, wired in `main/di`; the package never reads Church's environment. Enforced by `bun run validate:boundaries`.
- **Building blocks package** (2026-12-13, #1642): `@lunalabs/building-blocks` holds building blocks only — `Entity`, `BrandedId` and the shared errors (`DomainError`, `NotFoundError`). No logic and no church ideas; anything that names a church concept belongs to its module.
- **Shared config package**: `@church/app-config` is the one allowed application-specific package — plain shared config data (policy values and parked switches) read by server and web, defined by a Zod schema parsed once at module load, no logic beyond `withAllParkedOn`.
- **Shared domain rules package** (2026-11-22, #1003): `@church/domain-rules` is the one other allowed application-specific package — pure, dependency-free domain rules that the server (domain layer included) and the web must apply identically (the Church Slug rule and reserved words, Social Link network detection). It holds no config, I/O or framework code; a rule enters only when both apps need the very same answer.
- **Workspace Scope**: All package and application names are scoped under the `@church` namespace, except the reusable packages in `libs/`, scoped `@lunalabs`.
- **Atomic Commits**: Use conventional commits and keep changes small and focused.
- **Strict Linting**: Biome must pass before any commit.
- **Named Object Parameters**: Use one object parameter with a separately declared, descriptively named `interface` or `type` for application-facing inputs. Do not use positional data parameters, inline object parameter types, or inline object annotations/assertions in modified application code. External callback signatures are exempt only where the framework controls the signature.
- **Adopt house components on touch** (2026-12-02, #1386): when a change touches existing UI, move what it touches onto the shared components wherever look and behaviour stay the same, and improve or build on a shared component that almost fits rather than adding a one-off. This is a judgment rule for implementing and reviewing, not a mandate: don't rework untouched, working screens just to adopt a component. A swap that changes look or behaviour is its own deliberate change, with before/after screenshots.
- **Documentation First**: Significant changes must be planned in the `planning/` directory.
- **Maximum Context**: All planning and specifications must traverse the complete tree of documentation linked in `specifications-list.md`.

## Governance

- This constitution is the supreme law of the project.
- Amendments require a version bump and updates to all dependent templates.
- Compliance is verified during code reviews and via automated CI/CD checks.

**Version**: 1.13.0 | **Ratified**: 2026-05-03 | **Last Amended**: 2026-12-17
