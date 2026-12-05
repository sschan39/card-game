# Card-game on Ubuntu WSL

Start here when you need to find the running release, a service, or a database.

- [Install and update the deployment](SETUP.md)
- [CI, release delivery, and promotion](DELIVERY.md)
- [Check status, stop services, and recover data](OPERATIONS.md)

## How it runs

~~~text
Windows sign-in
  └─ Task Scheduler calls wsl.exe -d Ubuntu --exec /usr/bin/sleep infinity
       └─ Ubuntu systemd starts PostgreSQL, 4A, card-game and cloudflared

Players → Cloudflare HTTPS → Ubuntu cloudflared → card-game on 127.0.0.1:3000
                               card-game → 4A over private HTTPS on 127.0.0.1:8080
                               4A → PostgreSQL on 127.0.0.1:5432
~~~

The Windows task is called `Card-game Ubuntu keepalive`. It keeps WSL open after terminals close. It runs at Windows sign-in and depends on the PC staying awake. The Windows `Cloudflared` service is the previous connector. It should show **Stopped** and **Manual** during normal operation.

The public route is managed at **Cloudflare → Networking → Tunnels → card-game → Routes**. It points to `http://localhost:3000`. 4A, PostgreSQL, and the connector's metrics listener stay on loopback.

## Where to look

| Item | Ubuntu location or service |
| --- | --- |
| Local entry point | `/home/sschan39/projects/card-game/DEPLOYMENT.md` records the live hostname, releases, and database names |
| Game service and releases | `card-game-public.service` and `/home/sschan39/projects/card-game/releases/<commit>/` |
| Game config and service environment | `/home/sschan39/projects/card-game/config/public.json` and `public.env` beside it |
| Live game SQLite | `/home/sschan39/projects/card-game/data/public/card-game-4a.sqlite` |
| 4A service and releases | `accounts-4a.service` and `/opt/accounts-4a/releases/<commit>/` |
| 4A service config and TLS | `/etc/accounts-4a/service.env` and `/etc/accounts-4a/tls/` |
| 4A operator configuration | `/etc/accounts-4a/operator/`, restricted to root |
| PostgreSQL service and cluster | `postgresql@18-main.service` and `/var/lib/postgresql/18/main/` |
| 4A catalog and project databases | `foura_catalog` and `a4_card_game` |
| Project owner and runtime roles | `a4_card_game_owner` and `a4_card_game_runtime` |
| Ubuntu connector and credential | `cloudflared-card-game.service` and `/etc/cloudflared/card-game.token` |
| Custom service definitions | `/etc/systemd/system/`. PostgreSQL uses its packaged unit. |

Use `projects4a status --slug card-game` to find the project's authoritative database and role names. Use `pg_lsclusters` to locate the PostgreSQL cluster. Keep environment and credential values out of Git and support transcripts.
