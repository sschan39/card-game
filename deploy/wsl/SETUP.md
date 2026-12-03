# Install and update the WSL deployment

The [WSL runbook](README.md) lists the services and paths. Use **docs/RELEASE_RUNBOOK.md** in the Accounts 4A repo for PostgreSQL catalog bootstrap, project registration, credentials, and restore. Keep the Windows checkout for development and install pinned release copies in Ubuntu.

## First install

1. Enable systemd in Ubuntu WSL. In Windows Task Scheduler, create `Card-game Ubuntu keepalive` for your Windows user's sign-in. Run it while that user is signed in, without an execution time limit. Set the program to `wsl.exe` and arguments to `-d Ubuntu --exec /usr/bin/sleep infinity`. Start the task, close the Ubuntu terminal, and check that the task still shows **Running**.
2. Install PostgreSQL 18 in Ubuntu and keep the cluster on loopback. Follow the 4A release runbook using the catalog owner for Django migrations and a catalog reader for the HTTP service. Provision `card-game` with `projects4a register --enable-signup` and a new request UUID. The default storage prefix is `a4`. Use `projects4a status --slug card-game` to confirm the database and role names.
3. Place the pinned 4A release under `/opt/accounts-4a/releases/`. Run Gunicorn as a dedicated Linux account through `accounts-4a.service`, listening on `127.0.0.1:8080`. Give the service a TLS certificate for `127.0.0.1` and the runtime environment at `/etc/accounts-4a/service.env`. Keep the provisioner environment and owner secrets in the restricted operator directory. After provisioning as root, make the runtime secret for the new project readable by the service account. On this host it is in /etc/accounts-4a/runtime/, with owner root, group accounts4a, and mode 0640. Confirm 4A can use it by signing in as a player.
4. Export a reviewed game commit into a new release directory. In Ubuntu, use the supported Node runtime and run `npm ci` and `npm run build`. Start the built `apps/server/dist/index.js` through `card-game-public.service` with `NODE_ENV=production`. Its `CONFIG_FILE` points to `config/public.json`, with the exact public HTTPS origin, a loopback listener, and `http.trustProxy: "loopback"`.
5. Issue a game backend credential with `project.read`, `accounts.signup`, `sessions.create`, `sessions.verify`, `sessions.revoke`, `sessions.activity`, and `accounts.manage`. Set `ACCOUNTS_PROJECT_ID` and `ACCOUNTS_PROJECT_KEY` in the private game environment. Set `DATABASE_PATH` to the live SQLite file, `ACCOUNTS_URL` to `https://127.0.0.1:8080`, and `NODE_EXTRA_CA_CERTS` to the 4A CA file, `/etc/card-game-4a-ca.pem` on this host. Verify private 4A readiness and a scoped project probe.
6. Install Cloudflare's Ubuntu package, create or reuse the named tunnel, and publish the game hostname to `http://localhost:3000`. Run the Ubuntu connector as `cloudflared-card-game.service` using its protected token file. If moving from a Windows connector, wait for Ubuntu to connect before stopping Windows. Verify the public site again with the Windows service stopped and leave its start mode Manual for rollback.

## Choose and verify a release

Record the exact commit from each repo. Compare with remote `main` when releasing from GitHub. Build the committed source with its lockfile. Verify service startup, public CSS and JavaScript, 4A sign-in and deck access, and a WebSocket connection. Verify a complete two-player game when the release changes gameplay. Record the commits and results in the host inventory.

~~~sh
git status --short --branch
git log -1 --oneline
git ls-remote origin refs/heads/main
~~~

## Update one service at a time

1. Build the candidate in a new release directory and retain the previous one. Take the pre-upgrade backups in the [operations guide](OPERATIONS.md) before applying a database migration.
2. Apply 4A catalog migrations as the catalog owner. If the release adds project migrations, run `projects4a upgrade --project-id PROJECT_UUID`. Confirm that `projects4a status --slug card-game` still points to the intended database. Keep the project UUID and its credentials in the existing configuration.
3. Change the service's `WorkingDirectory` and `ExecStart` together. Reload systemd, restart the changed service, run the [operations checks](OPERATIONS.md), and update `DEPLOYMENT.md`.
4. For a compatible rollback, restore the former release paths and restart. If a change altered database compatibility, account for migrations and writes since the backup before restoring any data.
