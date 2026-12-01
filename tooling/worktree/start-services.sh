#!/bin/sh
# `db:start`: starts the primary checkout's local services and waits until
# healthy (ADR-0005). In shared mode (ADR-0018: the machine-shared values set
# CHURCH_SHARED_DATABASE_URL) it starts nothing, since the configured services
# serve every worktree on this machine; db:stop, db:down and db:watch still
# drive the local stack.
set -eu

here="$(dirname "$0")"
shared_values="$(git rev-parse --path-format=absolute --git-common-dir)/church-shared.env"
# Parsed and validated like env:local; invalid values stop db:start here.
database="$(bun "$here/shared-services-host.ts")"

if [ -n "$database" ]; then
  echo "Shared services are in use, PostgreSQL on $database (CHURCH_SHARED_DATABASE_URL in $shared_values); db:start starts no local services."
  exit 0
fi

exec sh "$here/shared-compose.sh" up --detach --wait
