# Docker development environment

[简体中文](docker-development.zh-CN.md)

`docker-compose.dev.yml` starts PostgreSQL, Redis, the Go backend and the Vite frontend.

## Start

```bash
docker compose -f docker-compose.dev.yml up --build
```

Or run the script in the repository root:

```bash
# macOS / Linux
./scripts/start-docker.sh

# Windows CMD or PowerShell
scripts/start-docker.bat
```

Run in the background:

```bash
./scripts/start-docker.sh --detach
scripts/start-docker.bat --detach
```

Once it is up:

- Frontend: <http://localhost:5173>
- Backend health check: <http://localhost:8080/health>
- PostgreSQL: `localhost:15432`, user `postgres`, password `root`, database `video_canvas`
- Redis: `localhost:16379`

Inside the frontend container, the Vite proxy reaches the backend at `http://backend:8080`; the browser still uses same-origin `/api/v1` and WebSocket URLs. The backend connects to the Compose service names through environment variables such as `APP_DATABASE_DSN` and `APP_REDIS_ADDR`. Do not use `127.0.0.1` in container configuration.

The start script removes dangling images on every start. The backend and frontend containers run `go mod download` and `bun install --frozen-lockfile` when they start, so after changing `go.mod`, `go.sum`, `package.json` or `bun.lock`, just rerun the script to pick up new dependencies. The dependency cache volumes are kept, so dependencies are not downloaded from scratch each time.

### Testing real-time canvas collaboration

```bash
docker compose -f docker-compose.dev.yml up --build --wait
```

Real-time collaboration can be turned on by default. Sign in as the owner of a regular canvas, choose "Enable real-time collaboration" (「开启实时协作」) from the canvas menu in the top-left corner, then invite an editor and a view-only member. To test a site where collaboration is turned off, set `APP_CANVAS_COLLABORATION_ENABLED=false` in `.env`. If a development instance is already using the ports, reuse that instance's Compose project and port settings.

## Common commands

```bash
# Start in the background
docker compose -f docker-compose.dev.yml up -d --build

# Follow logs
docker compose -f docker-compose.dev.yml logs -f backend web

# Run backend tests
docker compose -f docker-compose.dev.yml exec backend go test ./...

# Run frontend checks
docker compose -f docker-compose.dev.yml exec web bun run typecheck

# The canvas Agent is a separate service (the agent container in Compose) and starts with everything else by default.
# It runs the TypeScript sources in agent/ directly, so run npm ci in agent/ on the host first. After changing agent/src, restart it:
docker compose -f docker-compose.dev.yml restart agent
# Without the Agent: APP_AGENT_ENABLED=false docker compose -f docker-compose.dev.yml up -d

# Stop containers, keeping the database, Redis and uploaded assets
docker compose -f docker-compose.dev.yml down

# Also delete the volumes (wipes local development data)
docker compose -f docker-compose.dev.yml down -v
```

## How development works

- `backend/` and `web/` are bind-mounted, so code changes reach the containers immediately.
- The frontend uses Vite HMR.
- The backend uses Air to watch Go and YAML files, rebuilding and restarting on changes.
- `agent/` is also bind-mounted. The `agent` container keeps running its TypeScript sources (Node 22.19+ type stripping, no build step), and the backend calls it over HTTP. Sessions, runs and approvals are stored in the named volume `agent_data`. The development service token has a fixed default, so nothing needs to be configured.
- Uploaded assets are stored in the named volume `backend_assets` and survive container restarts.
- The JWT and AI master keys in Compose are for local development only. In production, inject them through a secrets manager or your deployment platform.
