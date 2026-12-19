#!/usr/bin/env bash
# Run only inside a fresh, local PostgreSQL fixture.
set -euo pipefail
[[ "$PGHOST" == 127.0.0.1 && "$PGDATABASE" == engineering_test ]] || exit 2
for f in ops/engineering-hub-phase2/{fixture,registry}.sql ops/engineering-hub-phase3/leases.sql \
  ops/engineering-hub-phase4/release.sql ops/engineering-hub-phase5/monitor.sql \
  ops/engineering-hub-phase6/agent_access.sql ops/engineering-hub-phase7/manager.sql \
  ops/developer-mcp/fixture.sql supabase/migrations/*_icetak_engineering_developer_mcp.sql \
  supabase/migrations/20261218030000_icetak_engineering_permissions.sql
do
  psql -X -v ON_ERROR_STOP=1 -qf "$f"
done
