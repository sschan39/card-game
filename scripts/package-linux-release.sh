#!/usr/bin/env bash
set -euo pipefail
umask 022

if [[ $# != 1 ]]; then
    echo 'Usage: package-linux-release.sh OUTPUT_DIRECTORY' >&2
    exit 2
fi

root=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
mkdir -p -- "$1"
output=$(cd -- "$1" && pwd -P)
cd "$root"

expected_node=$(<.node-version)
if [[ $(node -p 'process.platform + "-" + process.arch + " " + process.versions.node') != "linux-x64 $expected_node" ]]; then
    echo "Build this release on Linux x64 with Node $expected_node." >&2
    exit 1
fi

if git_commit=$(git rev-parse --verify HEAD 2>/dev/null); then
    commit="$git_commit"
else
    commit="${RELEASE_COMMIT:-}"
fi
if [[ ! "$commit" =~ ^[0-9a-f]{40}$ ]]; then
    echo 'A full Git commit is required. Set RELEASE_COMMIT for an exported checkout.' >&2
    exit 1
fi

name="card-game-$commit-linux-x64.tar.gz"
stage=$(mktemp -d "$output/.package.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
mkdir "$stage/release"

install -m 0644 package.json package-lock.json "$stage/release/"
for manifest in apps/*/package.json packages/*/package.json; do
    install -D -m 0644 "$manifest" "$stage/release/$manifest"
done
for app in admin deck-builder game-client server; do
    test -d "apps/$app/dist"
    cp -a -- "apps/$app/dist" "$stage/release/apps/$app/"
done
install -m 0644 scripts/smoke-linux-release.mjs "$stage/release/release-check.mjs"
node -e 'process.stdout.write(JSON.stringify({
  format: 1,
  commit: process.argv[1],
  node: process.versions.node,
  platform: process.platform,
  architecture: process.arch
}, null, 2) + "\n")' "$commit" > "$stage/release/release.json"

(
    cd "$stage/release"
    npm ci --omit=dev --no-audit --no-fund
)
tar -czf "$stage/$name" -C "$stage/release" .
(
    cd "$stage"
    sha256sum -- "$name" > "$name.sha256"
)
install -m 0755 deploy/wsl/stage-release.sh "$output/stage-release.sh"
mv -- "$stage/$name" "$stage/$name.sha256" "$output/"
printf 'Built release %s\n' "$output/$name"
