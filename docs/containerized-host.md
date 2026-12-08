# Containerized host

You can run the NanoClaw host inside a Docker container. The code of the host and of the agent is baked into images. The machine only holds state. Two env variables make this work. Both are optional. If you do not set them, nothing changes.

## Why this needs special handling

The host container talks to the real Docker daemon through the socket (`/var/run/docker.sock`). The daemon runs on the real machine. When the host starts an agent container, it sends `-v <source>:<target>` arguments. The daemon reads each `<source>` on the real machine, not inside the host container. A path like `/app/data/...` does not exist there. So the host must send the real path.

## Variables

| Variable                     | Values           | Default | Effect                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------- | ---------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NANOCLAW_AGENT_SOURCE`      | `mount`, `image` | `mount` | `mount`: bind `container/agent-runner/src` to `/app/src` and `container/skills` to `/app/skills` (read-only). `image`: skip these two mounts. The agent image already holds both paths. Any other value stops the host at startup.                                                                                                       |
| `NANOCLAW_HOST_PROJECT_ROOT` | absolute path    | unset   | The project root as the Docker daemon sees it. In the `-v` arguments sent to Docker, a source that equals the project root (`process.cwd()`) or is below it gets that prefix replaced. Sibling paths (for example `/app2` when the root is `/app`) and paths outside the root do not change. A relative value stops the host at startup. |

Both variables are read from the process environment first, then from `.env`.

Only the arguments sent to the daemon are translated. The mount checks (`assertMountSourcesExist`) and the mount policy use the local paths, because the host container can only see its own paths. Code: `translateHostPath` in `src/drivers/docker-driver.ts`.

Docker builds are not affected. The CLI uploads the build context, so a local path works.

## State layout

The host image keeps its code in `/app`. State is bind-mounted from the real machine. Use one state directory, `${NANOCLAW_STATE}`, and set `NANOCLAW_HOST_PROJECT_ROOT=${NANOCLAW_STATE}`. Then every agent mount (all are under `data/` or `groups/`) translates to a real path.

| Host container path | Real machine path             |
| ------------------- | ----------------------------- |
| `/app/data`         | `${NANOCLAW_STATE}/data`      |
| `/app/groups`       | `${NANOCLAW_STATE}/groups`    |
| `/app/logs`         | `${NANOCLAW_STATE}/logs`      |
| `/app/store`        | `${NANOCLAW_STATE}/store`     |
| `/app/templates`    | `${NANOCLAW_STATE}/templates` |
| `/app/config`       | `${NANOCLAW_STATE}/config`    |

`.env` is a symlink: `/app/.env` -> `/app/config/.env`. This way the file can be edited in the state directory and survives image updates.

## Compose setup

The `deploy/` directory holds the compose setup (compose file, mise tasks, README).
