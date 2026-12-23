# Docker 开发环境

[English](docker-development.md)

项目提供 `docker-compose.dev.yml`，启动 PostgreSQL、Redis、Go 后端和 Vite 前端。

## 启动

```bash
docker compose -f docker-compose.dev.yml up --build
```

也可以直接运行根目录脚本：

```bash
# macOS / Linux
./scripts/start-docker.sh

# Windows CMD 或 PowerShell
scripts/start-docker.bat
```

后台启动：

```bash
./scripts/start-docker.sh --detach
scripts/start-docker.bat --detach
```

启动后访问：

- 前端：<http://localhost:5173>
- 后端健康检查：<http://localhost:8080/health>
- PostgreSQL：`localhost:15432`，用户 `postgres`，密码 `root`，数据库 `video_canvas`
- Redis：`localhost:16379`

前端容器里的 Vite 代理通过 `http://backend:8080` 访问后端；浏览器仍然使用同源的 `/api/v1` 和 WebSocket 地址。后端通过 `APP_DATABASE_DSN`、`APP_REDIS_ADDR` 等环境变量连接 Compose 服务名，不要在容器配置里使用 `127.0.0.1`。

启动脚本会在每次启动时清理悬空镜像。后端和前端容器启动时分别执行 `go mod download`、`bun install --frozen-lockfile`，所以修改 `go.mod`、`go.sum`、`package.json` 或 `bun.lock` 后，重新运行脚本即可同步新增依赖；依赖缓存卷仍会保留，不需要每次重新下载全部依赖。

### 画布实时协作测试

```bash
docker compose -f docker-compose.dev.yml up --build --wait
```

站点默认允许开启实时协作。用所有者账号进入一张普通画布，在左上角画布菜单选择「开启实时协作」，再分别邀请编辑成员和仅查看者。若要测试站点关闭协作入口，可在 `.env` 中设置 `APP_CANVAS_COLLABORATION_ENABLED=false`。若已有开发实例占用端口，沿用该实例的 Compose 项目与端口配置。

## 常用命令

```bash
# 后台启动
docker compose -f docker-compose.dev.yml up -d --build

# 查看日志
docker compose -f docker-compose.dev.yml logs -f backend web

# 执行后端测试
docker compose -f docker-compose.dev.yml exec backend go test ./...

# 执行前端检查
docker compose -f docker-compose.dev.yml exec web bun run typecheck

# 画布 Agent 是独立的服务（compose 里的 agent 容器），默认随其它服务一起启动，不用额外参数。
# 它直接跑 agent/ 里的 TypeScript 源码，需要先在宿主机 agent/ 下 npm ci；改了 agent/src 后重启它即可：
docker compose -f docker-compose.dev.yml restart agent
# 不用 Agent：APP_AGENT_ENABLED=false docker compose -f docker-compose.dev.yml up -d

# 停止容器，保留数据库、Redis 和上传素材
docker compose -f docker-compose.dev.yml down

# 连数据卷一起删除（会清空本地开发数据）
docker compose -f docker-compose.dev.yml down -v
```

## 开发行为

- `backend/` 和 `web/` 以 bind mount 挂载，代码修改会立即进入容器。
- 前端使用 Vite HMR。
- 后端使用 Air 监听 Go 和 YAML 文件，修改后自动重新编译并重启。
- `agent/` 也是 bind mount：`agent` 容器常驻运行里面的 TypeScript 源码（Node 22.19+ 的类型剥离，不用构建），backend 通过 HTTP 调它；会话、运行、审批的数据在命名卷 `agent_data` 里。开发环境的服务令牌有固定的默认值，不用配置。
- 上传素材保存在命名卷 `backend_assets` 中，容器重启不会丢失。
- Compose 中的 JWT 和 AI 主密钥只用于本地开发；生产环境应通过密钥管理系统或部署平台注入。
