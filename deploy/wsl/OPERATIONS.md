# Operate and recover the WSL deployment

See the [WSL runbook](README.md) for the path map and the [setup guide](SETUP.md) for release updates.

## Check status

From Windows PowerShell:

~~~powershell
Get-ScheduledTask -TaskName 'Card-game Ubuntu keepalive'
Get-Service Cloudflared
wsl.exe --list --verbose
~~~

From Ubuntu:

~~~sh
systemctl is-active card-game-public accounts-4a postgresql@18-main cloudflared-card-game
systemctl show card-game-public accounts-4a -p WorkingDirectory -p ActiveState
pg_lsclusters
curl -fsS http://127.0.0.1:3000/readyz
curl -fsS --cacert /etc/card-game-4a-ca.pem https://127.0.0.1:8080/readyz
curl -fsS http://127.0.0.1:49312/ready
sudo journalctl -u card-game-public -u accounts-4a -u cloudflared-card-game -n 100
~~~

Check the public homepage and `/readyz`. When investigating account issues, also check sign-in and deck access. The game's readiness check covers its startup. 4A readiness reaches its catalog, while signing in reaches the project's database. If Cloudflare reports a healthy tunnel but the public site returns 502, check WSL, then the game listener and journal.

From a root Ubuntu shell, inspect the project without printing credentials:

~~~sh
set -a
. /etc/accounts-4a/operator/provision.env
set +a
cd "$(systemctl show accounts-4a -p WorkingDirectory --value)"
PYTHONPATH="$PWD/src" .venv/bin/python manage.py projects4a status --slug card-game
~~~

## Stop or restart

- Restart just the game with `sudo systemctl restart card-game-public` and check the public readiness endpoint. Players may need to sign in again because the game keeps its 4A session mapping in memory.
- Stop public access with `sudo systemctl stop cloudflared-card-game`. Use `sudo systemctl start cloudflared-card-game` to reopen it. During a connector rollback, start the Windows `Cloudflared` service explicitly and verify the public site.
- For downtime across all services, stop the connector, game, and 4A before PostgreSQL. Bring up PostgreSQL first, followed by 4A, the game, and the connector. Stopping a systemd service leaves it enabled for the next WSL boot.

## Back up and test recovery

The local rollback copies are useful during a release. Schedule and test off-machine backups for recovery. Include the deployed versions and protect account data, credential files, and PostgreSQL role dumps.

1. Use the game's SQLite backup command. In Ubuntu as the game service user, run it from the active release with a **new** private destination.

   ~~~sh
   game=/home/sschan39/projects/card-game
   cd "$(systemctl show card-game-public -p WorkingDirectory --value)"
   NODE_ENV=production CONFIG_FILE="$game/config/public.json" \
     DATABASE_PATH="$game/data/public/card-game-4a.sqlite" \
     "$game/runtime/node-v24.22.3-linux-x64/bin/node" apps/server/dist/index.js \
     backup /path/to/private-backup/card-game.sqlite
   ~~~

2. Use the names from 4A status. From a root shell with a private `backup_dir` selected, create logical dumps and record the roles needed for restoration.

   ~~~sh
   umask 077
   runuser -u postgres -- pg_dump -Fc foura_catalog > "$backup_dir/foura_catalog.dump"
   runuser -u postgres -- pg_dump -Fc a4_card_game > "$backup_dir/a4_card_game.dump"
   runuser -u postgres -- pg_dumpall --roles-only > "$backup_dir/postgresql-roles.sql"
   ~~~

3. Store the snapshots with their matched releases, service definitions, and securely backed-up 4A credentials and TLS configuration. Prevent account, deck, and match writes while taking a paired backup. Store it encrypted outside this WSL instance.
4. Restore into a separate environment first. Use the 4A release runbook to recreate the required roles and grants and restore both databases. Check that the original 4A project and account IDs match the game SQLite snapshot. Check sign-in, an owned deck, and a match or room before accepting the restore.

A blank reset replaces the project UUID as well as its data. Pair a new 4A credential with fresh game SQLite. Use the 4A migration process when preserving accounts is required.
