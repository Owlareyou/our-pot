#!/bin/bash
# Clears the passcode so the page shows the first-run "set passcode" screen again.
# Entries are kept. Every phone will ask for the new passcode.
set -euo pipefail
cd "$(dirname "$0")/.."
./scripts/sql.sh -c "update public.pot_settings set passcode_hash = null, set_at = null where id = 1; delete from public.pot_failed_tries;"
