#!/bin/sh
# `db:start`: starts the primary checkout's local services and waits until
# healthy (ADR-0005). In shared mode (ADR-0018: the machine-shared values set
# CHURCH_SERVICES_HOST) it starts nothing, since the services host serves
# every worktree on this machine; db:stop, db:down and db:watch still drive
# the local stack.
set -eu

here="$(dirname "$0")"
shared_values="$(git rev-parse --path-format=absolute --git-common-dir)/church-shared.env"
host=""
if [ -f "$shared_values" ]; then
  host="$(sed -n 's/^CHURCH_SERVICES_HOST=//p' "$shared_values" | tail -n 1)"
  host="$(printf '%s' "$host" | sed -e "s/^\(['\"]\)\(.*\)\1\$/\2/")"
fi

if [ -n "$host" ]; then
  echo "Shared services are in use on $host (CHURCH_SERVICES_HOST in $shared_values); db:start starts no local services."
  exit 0
fi

exec sh "$here/shared-compose.sh" up --detach --wait
