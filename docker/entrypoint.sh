#!/bin/sh
# Installs the dependencies when they no longer match the manifests, then runs the command.
# The lock guards installs against each other, not against a check already running in another
# terminal: changing dependencies during a check can make that check fail. Run it again.
set -eu

modules=/workspace/node_modules
stamp="$modules/.lock-hash"

# Lock the folder itself: `npm ci` empties it, which would remove a lock file kept inside.
exec 9<"$modules"
flock 9

# Covers the manifests and what npm last installed, so an `npm install` that is later
# reverted in git, or a manifest edited without the lock file, is noticed too.
state() {
  find /workspace -maxdepth 3 -name package.json -not -path '*/node_modules/*' -not -path '*/spikes/*' |
    sort | xargs cat /workspace/package-lock.json "$modules/.package-lock.json" 2>/dev/null |
    sha256sum | cut -d ' ' -f 1
}

if [ ! -f "$stamp" ] || [ "$(cat "$stamp")" != "$(state)" ]; then
  rm -f "$stamp"
  npm ci
  state >"$stamp"
fi

exec 9<&-
exec "$@"
