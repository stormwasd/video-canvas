# Production Docker deployment

[简体中文](docker-production.zh-CN.md)

> The admin console is still being translated. Menu names below are given in English, followed by the current Chinese label in parentheses. Log messages quoted here are printed in Chinese.

GitHub Actions runs only when a `v*` tag is pushed or a GitHub Release is published. The pipeline first runs the backend and frontend format, type, lint and unit-test checks. Only when all of them pass does it build and push three GHCR images (the updater is only used if you enable one-click upgrades):

```text
ghcr.io/<GitHub user or org>/video-canvas-backend:<tag>
ghcr.io/<GitHub user or org>/video-canvas-web:<tag>
ghcr.io/<GitHub user or org>/video-canvas-updater:<tag>
```

## Release

```bash
git tag v1.0.0
git push origin v1.0.0
```

Once the release finishes, the images are tagged `1.0.0`, `1.0` and `latest`.

## Start

On the deployment machine, prepare the environment variables (preferably in a `.env` file next to the Compose file; do not commit it):

```dotenv
IMAGE_OWNER=your-github-owner
IMAGE_TAG=1.0.0
POSTGRES_PASSWORD=change-this
APP_JWT_SECRET=change-this
APP_AI_SECRET_KEY=change-this
APP_SERVER_ALLOWED_ORIGINS=https://canvas.example.com
WEB_PORT=38080
```

Log in to GHCR and start:

```bash
docker login ghcr.io
docker compose pull
docker compose up -d
```

The frontend container serves static files and forwards `/api/`, `/api/v1/ws` and `/files/` to the backend. By default, assets are stored on a local disk volume inside the container. In production, object storage is recommended. Sign in to the admin console as a super admin, go to **System settings → Storage** (「系统设置 → 存储配置」), add Alibaba Cloud OSS, Tencent Cloud COS, AWS S3 or Cloudflare R2, and set it as the default once the connection test passes. No environment variables or restarts are needed. Keys are encrypted with `APP_AI_SECRET_KEY` before being stored, and the page lets you write them but never read them back. Switching storage only affects new assets; existing assets are still read from their original storage.

> Upgrading from an older version: if you previously configured object storage with `APP_STORAGE_DRIVER=s3` and the `APP_STORAGE_S3_*` environment variables (and those variables actually reached the backend container), the first start after upgrading imports them as a storage named 「迁移自环境变量」 ("migrated from environment variables") and makes it the default, so existing assets keep working. You can remove those variables after the import. The import requires `APP_AI_SECRET_KEY`; without it, the backend refuses to start and explains why.

## Upgrades and database migrations

The database schema is defined by the migration files embedded in the backend image. When a new backend version starts, it first applies any pending migrations and only then starts serving. If a migration fails, the process exits and the log shows the SQL error, so it never runs against a half-migrated database. When upgrading from a version before migrations were introduced (v0.3.2 and earlier), the first start brings the old database up to the baseline schema automatically.

The recommended way to upgrade is the `update.sh` script in your deployment directory (`deploy.sh` downloads it; you can also run `curl -fsSL https://raw.githubusercontent.com/zaylora/video-canvas/master/scripts/update.sh -o update.sh`):

```bash
./update.sh               # Upgrade to the latest release on GitHub
./update.sh --tag 0.4.0   # Upgrade or roll back to a specific version
```

It runs these steps in order: update `IMAGE_TAG` → fetch the Compose file for the target version → pull images → **back up the database** to `backups/` (keeping the latest 3) → recreate containers → wait until `/health` reports the target version. If any step fails, it rolls back to the original version automatically. Run `./update.sh --help` for all options. Deployments using `IMAGE_TAG=latest` cannot confirm the version or roll back automatically, so pin a specific version instead.

Without the script, back up manually first (migrations only go forward and are never rolled back automatically), then change `IMAGE_TAG` in `.env` to the target version and run `docker compose pull && docker compose up -d`:

```bash
docker compose exec -T postgres pg_dump -U postgres -Fc video_canvas > backup-$(date +%Y%m%d%H%M).dump
```

### One-click upgrades from the admin console (optional)

Once enabled, a super admin can upgrade or roll back with a button under **System settings → Version and upgrades** (「系统设置 → 版本与升级」). The process is exactly the same as `update.sh`, because it runs `update.sh` inside the updater container. The updater mounts `docker.sock`, **which is equivalent to root access on the server**, so it does not start by default:

```bash
# Run in the deployment directory. New deployments from deploy.sh already have UPDATER_TOKEN in .env; for older deployments, add it first
grep -q '^UPDATER_TOKEN=' .env || echo "UPDATER_TOKEN=$(openssl rand -hex 32)" >> .env
docker compose up -d                      # Let the backend pick up the token
docker compose --profile updater up -d    # Start the updater
```

- Start the updater from the deployment directory on the host: it mounts the current directory as `/deploy`.
- One-click upgrades only go to the latest release the console has found, and rollbacks only go back to the version before the most recent one-click upgrade. One-click upgrades are unavailable when the deployment uses `IMAGE_TAG=latest`.
- The updater does not recreate itself during an upgrade. To upgrade the updater itself, run `docker compose --profile updater up -d` again in the deployment directory.
- To disable it: `docker compose --profile updater rm -sf updater`.

### Real-time canvas collaboration (beta)

Real-time collaboration can be turned on by default. After a one-click upgrade to a version with this default, canvas owners can enable it canvas by canvas from the canvas menu.

To stop more canvases from enabling it, set `APP_CANVAS_COLLABORATION_ENABLED=false` in the deployment directory's `.env` and run `docker compose up -d backend`. Canvases that already have it enabled can still be edited together. To end collaboration on a canvas, the owner chooses "Turn off collaboration" (「关闭协作」); the canvas goes back to single-owner editing from the last confirmed version, and existing members can still view it.

### Agent service

The canvas Agent is a separate long-running service (the `agent` container, image `video-canvas-agent`, Pi Durable + SQLite) and **starts with Compose by default**:

- Sessions, runs, approvals, events and conversation history live in the agent container's own data (the `agent_data` volume). The backend checks logins, reverse-proxies the frontend's requests, and provides platform capabilities (canvas reads and writes, model proxying and billing, generation tasks, assets).
- If the service restarts with runs still in progress, runs resume automatically when the downtime is no longer than `AGENT_RESUME_WINDOW_SECONDS` (300 seconds by default), and the UI shows them as resuming. Beyond that, they are marked as interrupted and the user can continue them. Restarting the backend does not affect runs.
- It can be released on its own schedule and keep up with Pi updates. The backend image does not include Node.

The service is only reachable inside the Compose network and exposes no ports. The backend and the agent authenticate each other with a shared service token (`AGENT_SERVICE_TOKEN` in `.env`). The token is the only credential, so treat it like a password. **`deploy.sh` generates it for new deployments, and `update.sh` (including one-click upgrades) generates one when upgrading from a version without the separate Agent service and `.env` does not have it yet.** An existing token is never changed.

- **Check that it is running**: `docker compose ps` shows `agent` as healthy, and the backend start-up log contains 「画布 Agent 平台 API 已启动」 ("canvas Agent platform API started"). The agent's health check also includes a self-check: after starting, it confirms with the backend that the external-ID encoding key matches. **If it does not match, the agent reports unhealthy** (which makes a one-click upgrade roll back automatically), and the log explains how to fix it. The backend uses `id_key` from the configuration file in its image by default, and the agent's `AGENT_ID_KEY` also defaults to `id_key`. You only need to set `AGENT_ID_KEY` in `.env` if you changed the backend's key.
- **Running without the Agent**: set `APP_AGENT_ENABLED=false` in `.env`. The Agent in the canvas then says it is unavailable (the agent container still starts and uses almost no resources when idle). The Agent also needs an agent-type model published under **AI configuration** (「AI 配置」) in the admin console before any model is available.
- **Old sessions are not migrated**: after upgrading from a version where the Agent ran inside the backend container, the canvas shows new sessions from the agent service. Old sessions stored in the backend database are no longer shown (the data is still there, and old runs remain visible in the admin console's run records, exports and statistics).
- **Run records, exports and statistics in the admin console**: new and old runs appear in the same list. New runs show up a few seconds after they actually end (up to about 10 seconds), and summaries update the same way after ratings and undos.
- **Gemini tool call IDs**: the original ID contains `thoughtSignature` and can be thousands of characters long. It is kept in the Agent's Pi conversation history for the next model request. Tool records, canvas changes and run timelines sent to the backend only use a deterministic short correlation ID (at most 64 characters). Approvals keep the original ID internally so the conversation can be restored, while exported approval IDs use the short correlation ID. Do not truncate the original ID, and do not use the correlation ID in place of a write tool's idempotency key.
- **Restarting the agent container**: unfinished runs resume within the window above. On shutdown, the service has up to 30 seconds to wrap up and does not abort runs.
- Only **one** agent container is supported. Do not scale it to multiple replicas (SQLite has a single writer). `agent_data` is a local volume; do not move it to network storage.
- The agent container does not access Postgres and holds no channel keys. Model calls (including billing), canvas reads and writes, generation tasks and assets all go through the backend.

**Upgrades and backups**

Besides the Postgres dump `pre-<version>-<time>.dump`, `update.sh` (including one-click upgrades) also backs up the agent's data **online** to `backups/pre-<version>-<time>.agent.sqlite`. It needs no downtime and does not interrupt runs: it reads the `agent_data` volume with the target version's image and runs an integrity check after the backup. Both kinds of backup keep the latest `--keep-backups` copies. **A failed backup stops the upgrade** (services stay as they were). An empty volume (the first upgrade to a version with the Agent service) does not count as a failure. Agent data only migrates forward (migrations only add things), so back it up before upgrading.

A failed upgrade rolls back to the old version automatically. If the new version has already upgraded the agent's data and the old image therefore refuses to start (the log says 「数据库的版本 N 比当前代码新」, "database version N is newer than the current code"), `update.sh` reports that manual action is needed and points to the backup file. Either switch back to the new image, or restore with the steps below.

**Restoring the agent's data** (run in the deployment directory; stop the agent first and start it again after restoring):

```bash
docker compose stop agent
docker compose run --rm --no-deps -T --entrypoint sh agent -c \
  'rm -f /data/agent.sqlite /data/agent.sqlite-wal /data/agent.sqlite-shm && cat > /data/agent.sqlite' \
  < backups/pre-0.4.0-20261026120000.agent.sqlite      # Replace with the backup file to restore
docker compose up -d agent
```

Manual backup (can be done at any time without stopping the service):

```bash
docker compose run --rm --no-deps -T --entrypoint sh agent -c \
  'AGENT_DB_PATH=/data/agent.sqlite node dist/backup-cli.js /tmp/b.sqlite 1>&2 && cat /tmp/b.sqlite' > backups/manual-$(date +%Y%m%d%H%M%S).agent.sqlite
```

**Rolling back after upgrading from an old version**: roll back the images with `update.sh --tag <old version>`. In the old version, the Agent runs inside the backend container and shows the old sessions from the backend database. New sessions from the agent service stay in the `agent_data` volume (they are still there if you upgrade again). **Unfinished new runs do not resume after rolling back**, so wait for them to finish first. To remove the agent's data completely, run `docker compose down` and then `docker volume rm <project name>_agent_data` (make sure you have a backup first).

**Known limitation**: agent events and sessions are not yet cleaned up after a retention period, so the data only grows. Size the `agent_data` volume for your usage; backup files grow along with it.

### Web tools and search (optional)

The canvas Agent looks things up and reads web pages (`web_search`, `web_fetch`) through a pi-web-access MCP subprocess that it manages itself, and uses `get_search_content` to read full content page by page. Web requests no longer go through the backend. The platform still decides whether web tools are offered in each turn, and every call follows the Agent's timeline, cancellation and step limits. Each canvas run segment can search or fetch at most 20 times; the Agent assistant in the admin console has no limit, and reading cached pages does not count. Web pages are treated as untrusted material, and instructions in them are never followed.

- **Switch**: on by default. Set `APP_AGENT_WEB_ENABLED=false` in `.env` to turn it off; the model then does not see these tools.
- **Search providers**: by default, Exa's public keyless MCP can be used, but it is rate-limited. In production, configure your own `EXA_API_KEY`, `BRAVE_API_KEY` or `TAVILY_API_KEY` in `.env`; Compose passes them only to the Agent. `FIRECRAWL_API_KEY` is also supported. These credentials are never included in model prompts. Recreate the Agent container after changing the configuration.
- **Fetching**: the Agent first asks the site for Markdown, then extracts the HTML body. Browser cookies, GitHub cloning, video and PDF are not enabled. The fallback to third-party hosted content extraction is off.
- **Self-hosted search**: `APP_AGENT_SEARXNG_URL` is also mapped to the subprocess's `SEARXNG_BASE_URL`. The plugin still checks the outbound policy for that address. The default Compose address `http://searxng:8080` resolves to a private network, so the trusted-intranet exception from the old Go implementation does not carry over. For now, a dedicated search key is preferred; a self-hosted endpoint needs separate verification and must not bypass the check by opening up the intranet broadly. The platform web switch is still `APP_AGENT_WEB_ENABLED`.
- **Isolation and resources**: each user session has its own MCP process and configuration directory, under `web-access/` in the Agent data volume. At most 8 processes are kept, and processes idle for more than 15 minutes are reclaimed. After a process is reclaimed or fails, or the service restarts, old response IDs may no longer work and the page needs to be read again. When capacity is reached, idle processes are reclaimed first; if all are busy, the Agent is told to retry later. Interrupted paid requests are not replayed automatically.
- **Development proxy**: only the local development Compose file sets `AGENT_WEB_ALLOW_FAKE_IP=true`, which allows the `198.18.0.0/15` range used by proxies. It is off in production, and other private addresses remain subject to the plugin's outbound check.
- Search terms are sent to third parties. The system prompt tells the Agent not to put unpublished scripts or dialogue into search terms. Turn web access off for deployments with confidentiality requirements.

Check migration status (read-only):

```bash
docker compose run --rm --no-deps backend migrate status
```

When rolling back to an older image after the new version has already applied migrations, the old program refuses to start with the message 「数据库已执行过本程序没有的迁移」 ("the database has migrations this program does not know about"). If you have confirmed that those migrations only add tables or columns (backward compatible), set `APP_DATABASE_ALLOW_NEWER_SCHEMA=true` to let the old version run normally. Otherwise, restore from the backup taken before the upgrade:

```bash
docker compose stop backend plugin-runner
docker compose exec -T postgres pg_restore -U postgres -d video_canvas --clean --if-exists < backup-xxx.dump
```
