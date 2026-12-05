#!/usr/bin/env bash
set -euo pipefail
umask 022

if [[ $# != 2 ]]; then
    echo 'Usage: stage-release.sh RELEASE_ARCHIVE RELEASES_DIRECTORY' >&2
    exit 2
fi

archive_dir=$(cd -- "$(dirname -- "$1")" && pwd -P)
name=$(basename -- "$1")
if [[ ! "$name" =~ ^card-game-([0-9a-f]{40})-linux-x64\.tar\.gz$ ]]; then
    echo 'Expected a named card-game Linux x64 release archive.' >&2
    exit 2
fi
commit="${BASH_REMATCH[1]}"
read -r digest checksum_name < "$archive_dir/$name.sha256"
if [[ ! "$digest" =~ ^[0-9a-f]{64}$ || "$checksum_name" != "$name" ]]; then
    echo 'Checksum file does not identify this archive.' >&2
    exit 1
fi
(
    cd "$archive_dir"
    printf '%s  %s\n' "$digest" "$name" | sha256sum --check -
)

mkdir -p -- "$2"
releases=$(cd -- "$2" && pwd -P)
target="$releases/$commit"
exec 9>"$releases/.stage.lock"
flock 9
if [[ -e "$target" ]]; then
    if [[ -f "$target/.release-archive-sha256" ]] && [[ $(<"$target/.release-archive-sha256") == "$digest" ]]; then
        printf 'Release already staged at %s\n' "$target"
        exit 0
    fi
    echo "Release directory already exists with another archive: $target" >&2
    exit 1
fi

staging=$(mktemp -d "$releases/.stage.XXXXXX")
trap 'rm -rf -- "$staging"' EXIT
tar --extract --gzip --no-same-owner --no-same-permissions --file "$archive_dir/$name" --directory "$staging"
node -e 'const m = require(process.argv[1]); if (m.commit !== process.argv[2]) process.exit(1)' \
    "$staging/release.json" "$commit"
node "$staging/release-check.mjs" "$staging"
printf '%s\n' "$digest" > "$staging/.release-archive-sha256"
mv -T -- "$staging" "$target"
printf 'Release staged at %s\n' "$target"
