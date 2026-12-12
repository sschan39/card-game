#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# != 0 || $EUID == 0 ]]; then
    echo 'Run prepare-update.sh as the game service user.' >&2
    exit 2
fi

game="$HOME/projects/card-game"
cache="$game/cache/delivery"
remote=https://github.com/sschan39/card-game.git
mkdir -p "$cache"
exec 9>"$cache/.prepare.lock"
flock 9

git_dir="$cache/github.git"
if [[ ! -d "$git_dir" ]]; then git init --bare --quiet "$git_dir"; fi
GIT_TERMINAL_PROMPT=0 git --git-dir="$git_dir" fetch --quiet --depth=1 "$remote" refs/heads/main
commit=$(git --git-dir="$git_dir" rev-parse FETCH_HEAD)
printf 'GitHub main: %s\n' "$commit"

target="$game/releases/$commit"
if [[ -s "$target/.release-archive-sha256" && -f "$target/apps/server/dist/index.js" ]]; then
    printf 'Already staged: %s\n' "$target"
    exit 0
fi

scratch=$(mktemp -d "$cache/${commit:0:8}.XXXXXX")
printf 'Build logs: %s\n' "$scratch"
mkdir "$scratch/source"
git -c core.autocrlf=false --git-dir="$git_dir" archive "$commit" | tar -x -C "$scratch/source"
cd "$scratch/source"
version=$(<.node-version)
export PATH="$game/runtime/node-v$version-linux-x64/bin:$PATH"
if [[ $(node -p 'process.versions.node' 2>/dev/null || true) != "$version" ]]; then
    echo "Install Node $version under $game/runtime before preparing this release." >&2
    exit 1
fi
export npm_config_cache="$game/cache/npm"

step() {
    local name=$1
    shift
    printf 'Running %s\n' "$name"
    if "$@" >"$scratch/$name.log" 2>&1; then
        printf '%s passed\n' "$name"
    else
        tail -c 12000 "$scratch/$name.log" >&2
        return 1
    fi
}

step install npm ci --no-audit --no-fund
step typecheck npm run typecheck
step tests npm test -- --maxWorkers=2 --reporter=dot
step build npm run build
step package env RELEASE_COMMIT="$commit" bash scripts/package-linux-release.sh "$scratch/artifact"
bash deploy/wsl/stage-release.sh "$scratch/artifact/card-game-$commit-linux-x64.tar.gz" "$game/releases"
