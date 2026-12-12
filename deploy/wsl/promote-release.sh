#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# != 2 || $EUID != 0 || ! "$1" =~ ^/[A-Za-z0-9._/-]+$ || ! "$2" =~ ^[0-9a-f]{40}$ ]]; then
    echo 'Usage: sudo bash promote-release.sh ABSOLUTE_GAME_DIRECTORY FULL_COMMIT' >&2
    exit 2
fi

game=$(realpath -e -- "$1")
commit=$2
target="$game/releases/$commit"
unit=card-game-public.service
dropin_dir="/etc/systemd/system/$unit.d"
dropin="$dropin_dir/90-game-release.conf"
ready=http://127.0.0.1:3000/readyz

exec 9>/run/lock/card-game-promote.lock
flock 9
systemctl is-active --quiet "$unit"
owner=$(systemctl show "$unit" -p User --value)
current=$(systemctl show "$unit" -p WorkingDirectory --value)
current_node=$(systemctl show "$unit" -p ExecStart --value | sed -n 's/^{ path=\([^ ]*\) ;.*/\1/p')
if [[ -z "$owner" || "$owner" == root || "$current" != "$game/releases/"* || "$current_node" != "$game/runtime/"*/bin/node ]]; then
    echo 'The live service does not match the expected WSL deployment paths.' >&2
    exit 1
fi
if [[ "$current" == "$target" ]]; then
    curl --fail --silent --show-error --max-time 3 "$ready"
    printf '\nAlready live: %s\n' "$commit"
    exit 0
fi
if [[ ! -s "$target/.release-archive-sha256" || ! -f "$target/apps/server/dist/index.js" ]]; then
    echo 'Stage and smoke-test this commit before promotion.' >&2
    exit 1
fi

version=$(python3 - "$target/release.json" "$commit" <<'PY'
import json
import re
import sys

with open(sys.argv[1]) as manifest_file:
    manifest = json.load(manifest_file)
if (manifest.get('format'), manifest.get('commit'), manifest.get('platform'), manifest.get('architecture')) != (1, sys.argv[2], 'linux', 'x64'):
    sys.exit('Release manifest does not match the requested Linux commit.')
version = manifest.get('node', '')
if not re.fullmatch(r'\d+\.\d+\.\d+', version):
    sys.exit('Invalid Node version in release manifest.')
print(version)
PY
)
node="$game/runtime/node-v$version-linux-x64/bin/node"
[[ $(runuser -u "$owner" -- "$node" -p 'process.versions.node') == "$version" ]]

runuser -u "$owner" -- mkdir -p "$game/backups"
backup=$(runuser -u "$owner" -- mktemp -d "$game/backups/release-${commit:0:8}.XXXXXX")
(
    cd "$current"
    runuser -u "$owner" -- env NODE_ENV=production CONFIG_FILE="$game/config/public.json" \
        DATABASE_PATH="$game/data/public/card-game-4a.sqlite" \
        "$current_node" apps/server/dist/index.js backup "$backup/card-game.sqlite"
)
printf 'Pre-release backup: %s\n' "$backup/card-game.sqlite"

mkdir -p "$dropin_dir"
change=$(mktemp -d "$dropin_dir/.release.XXXXXX")
if [[ -e "$dropin" ]]; then cp -a "$dropin" "$change/previous"; fi
revert=false
finish() {
    local status=$?
    if "$revert"; then
        printf 'Restoring previous service path: %s\n' "$current" >&2
        if [[ -e "$change/previous" ]]; then
            mv -f -- "$change/previous" "$dropin"
        else
            rm -f -- "$dropin"
        fi
        if ! systemctl daemon-reload || ! systemctl restart "$unit"; then
            echo 'The previous service could not be restarted. Check the systemd journal.' >&2
        fi
    fi
    rm -f -- "$change/previous" "$change/next"
    rmdir "$change"
    exit "$status"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

printf '[Service]\nWorkingDirectory=%s\nExecStart=\nExecStart=%s apps/server/dist/index.js\n' \
    "$target" "$node" > "$change/next"
chmod 0644 "$change/next"
revert=true
mv -f -- "$change/next" "$dropin"
systemctl daemon-reload
systemctl restart "$unit"
if [[ $(systemctl show "$unit" -p WorkingDirectory --value) != "$target" ]]; then
    echo 'The running service did not select the requested release.' >&2
    exit 1
fi
for attempt in {1..20}; do
    if [[ $(curl --fail --silent --max-time 2 "$ready" || true) == '{"status":"ready"}' ]]; then
        revert=false
        printf 'Live release: %s\nPrevious release: %s\n' "$target" "$current"
        exit 0
    fi
    sleep 1
done
echo 'The new release did not become ready.' >&2
exit 1
