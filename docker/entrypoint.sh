#!/bin/sh
# Installs the dependencies when package-lock.json has changed, then runs the command.
set -eu

modules=/workspace/node_modules
stamp="$modules/.lock-hash"

# Lock the folder itself: `npm ci` empties it, which would remove a lock file kept inside.
exec 9<"$modules"
flock 9

wanted=$(sha256sum /workspace/package-lock.json | cut -d ' ' -f 1)
if [ ! -f "$stamp" ] || [ "$(cat "$stamp")" != "$wanted" ]; then
  rm -f "$stamp"
  npm ci
  echo "$wanted" >"$stamp"
fi

exec 9<&-
exec "$@"
