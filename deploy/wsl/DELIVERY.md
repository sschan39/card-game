# CI and release delivery

[WSL deployment entry point](README.md) · [Backup and recovery](OPERATIONS.md)

## Workflow templates

Both GitHub Actions workflows are disabled. Their `.yml.disabled` files preserve the definitions for future use. Run the build and release checks locally using the commands below.

| Event if enabled | Workflow result |
| --- | --- |
| Pull request or push to `main` | **CI / Build and test** installs from the npm lockfile, typechecks, runs all Vitest projects, and builds the four apps. It packages the Linux x64 release, stages and boots that archive in a disposable directory, and uploads the tested files. |
| Stable tag such as `v1.2.3` | The same checks run for the tagged commit. A GitHub Release is published only after the commit is verified as an ancestor of remote `main` and the archive passes the checks. |
| Manual **Coverage benchmark** run | Runs the existing coverage suite and uploads any generated report. The 99% thresholds still determine this workflow's result. The separate **Build and test** check determines whether test failures block the release. |

After enabling CI and confirming a successful run, **Build and test** can serve as a required check in the `main` branch rules. The publishing job alone needs write access to repository contents. The verification job can run with read access and disposable configuration. [GitHub Actions artifacts](https://docs.github.com/en/actions/tutorials/store-and-share-data) · [Required status checks](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)

The Accounts 4A repo defines its own PostgreSQL and Flyway checks. Run that workflow from the authority's own remote once configured. The game's test suite checks the federation contract with its fixtures. Verify production sign-in against the real 4A deployment during rollout.

## Routine GitHub update

On this WSL deployment, install the helpers once from a reviewed checkout. Run this in Ubuntu, using the absolute path to the checkout:

~~~sh
install -m 0755 /path/to/checkout/deploy/wsl/prepare-update.sh "$HOME/projects/card-game/operations/prepare-update.sh"
sudo install -m 0755 /path/to/checkout/deploy/wsl/promote-release.sh /usr/local/sbin/card-game-promote
~~~

For each update:

1. Run ~/projects/card-game/operations/prepare-update.sh. It fetches GitHub main into a private cache and prints the exact commit. It installs from the lockfile, typechecks, runs the ordinary suite, builds, and stages the tested archive. A commit already staged is reused.
2. Review database changes and choose when to briefly restart the game. Run sudo card-game-promote "$HOME/projects/card-game" FULL_COMMIT with the commit printed above. Promotion backs up the live SQLite database and switches the game service. If the new release fails local readiness, the command reinstates the previous service configuration. Review database compatibility before using an older release against the live database.
3. Check public readiness, a player sign-in through 4A, deck access, and the WebSocket connection. Record the active commit and the backup location in DEPLOYMENT.md.

The current host uses an installed Node runtime under ~/projects/card-game/runtime. Install the exact version from the candidate's .node-version before preparing a release that updates Node.

## What the release includes

A release contains `card-game-<commit>-linux-x64.tar.gz`, its `.sha256` checksum, and `stage-release.sh`. The archive contains the server, game client, deck builder, and admin build, along with the production npm dependencies needed on Linux x64. The `release.json` manifest records the full commit, platform, architecture, and exact Node version. Use Ubuntu 22.04 to match the deployment host and keep its Node version aligned with `.node-version`.

Build it locally from a reviewed checkout on Linux x64:

~~~sh
npm ci
npm run typecheck
npm test -- --maxWorkers=2
npm run build
bash scripts/package-linux-release.sh outputs/release
bash deploy/wsl/stage-release.sh outputs/release/card-game-*-linux-x64.tar.gz /path/to/disposable-releases
~~~

The smoke check starts the packed application with a temporary database and exercises readiness, the card catalog, linked assets and their MIME types, registration and starter-deck access, and the WebSocket upgrade. It uses the release's own Node modules. The archive keeps database contents, live configuration, and credentials on the deployment host.

## Promote a release to WSL

Build and smoke-test the reviewed commit locally. Copy the verified archive, checksum, and staging script together to the WSL host. Keep the full commit from the release manifest with the deployed release record.

Run staging as the game service user so the candidate starts with the same local permissions. Use the installed game Node runtime when staging from WSL:

~~~sh
game="$HOME/projects/card-game"
export PATH="$game/runtime/node-v$(cat /path/to/checkout/.node-version)-linux-x64/bin:$PATH"
bash /path/to/download/stage-release.sh \
  /path/to/download/card-game-COMMIT-linux-x64.tar.gz "$game/releases"
~~~

On a host without the checkout, use the pinned Node version documented for the downloaded release. The staging command verifies the checksum, boots the new release on a temporary loopback port, and installs it under `releases/<full-commit>` after the smoke check passes. It does not modify the running service.

For the live switch:

1. Record the service's existing `WorkingDirectory` and `ExecStart`. Inspect how the new release changes storage before choosing a maintenance window. Take the matching SQLite snapshot in the [operations guide](OPERATIONS.md). Keep the 4A project and credentials associated with that database.
2. As an operator, update the systemd service or its drop-in to point `WorkingDirectory` at the staged directory. Use the pinned Node binary with `apps/server/dist/index.js`. Keep the installed game config file, environment file, data, and log paths in service configuration. In a systemd drop-in, clear the old `ExecStart` with an empty assignment before setting a new one.
3. Reload systemd and restart `card-game-public.service`. Verify the effective working directory and public `/readyz`. Then check player sign-in through 4A, deck access, and a WebSocket connection from the live hostname. Update `DEPLOYMENT.md` with the active commit and verification.
4. For a compatible rollback, restore the previous service paths and restart. Use the paired pre-release data snapshot when a migration prevents the prior release from reading the current database. Account for writes made since that snapshot before restoring.

The operator builds and verifies the release locally, then switches the service on the WSL host. Cloudflare continues serving the same hostname while the host configuration selects the active release. Use the [setup guide](SETUP.md) when rebuilding the host.
