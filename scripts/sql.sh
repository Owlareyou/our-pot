#!/bin/bash
# Runs SQL against the Supabase project with BooJoe's access token, without printing it.
#   ./scripts/sql.sh db/schema.sql        run a file
#   ./scripts/sql.sh -c "select 1"        run a statement
# The token and project ref come from BooJoe's git-ignored .env (override with POT_ENV).
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE="${POT_ENV:-../BooJoe/.env}"
[ -f "$ENV_FILE" ] || { echo "No $ENV_FILE"; exit 1; }
set -a; source "$ENV_FILE"; set +a
if [ "${1:-}" = "-c" ]; then SQL="$2"; else SQL="$(cat "$1")"; fi
python3 -c 'import json,sys; print(json.dumps({"query": sys.argv[1]}))' "$SQL" \
  | curl -sS -X POST "https://api.supabase.com/v1/projects/$SUPABASE_PROJECT_REF/database/query" \
      -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "Content-Type: application/json" --data-binary @-
echo
