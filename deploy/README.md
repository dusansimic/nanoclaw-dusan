# NanoClaw in Docker (images from GitHub Actions)

This folder runs NanoClaw only from Docker images. The code is inside the images.
Your machine holds state only. No source code is mounted.

## Parts

| Part        | Image                                        | Job                                                                                           |
| ----------- | -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `onecli-db` | `postgres:18-alpine`                         | Database of OneCLI. No published port.                                                        |
| `onecli`    | `ghcr.io/onecli/onecli:1.45.0`               | Credential gateway. Console on `127.0.0.1:10254`. Proxy on `172.17.0.1:10255` (docker0 only). |
| `nanoclaw`  | `ghcr.io/dusansimic/nanoclaw-host:<tag>`     | The NanoClaw host process. Starts agent containers through the Docker socket.                 |
| agent       | `ghcr.io/dusansimic/nanoclaw-agent@<digest>` | One container for each session. The host image knows its exact reference (`CONTAINER_IMAGE`). |

Workflow `.github/workflows/images.yml` builds both images on each push to `main`.
Tags: `sha-<short>` and `latest`. The host image points to the agent image of the same commit.

State folder (`NANOCLAW_STATE`, default `deploy/state`):

| Folder               | Mounted at                     | Content                                                                    |
| -------------------- | ------------------------------ | -------------------------------------------------------------------------- |
| `data`               | `/app/data`                    | Databases, sessions, upgrade marker                                        |
| `groups`             | `/app/groups`                  | Agent group files and memory                                               |
| `logs`               | `/app/logs`                    | Host logs                                                                  |
| `store`, `templates` | `/app/store`, `/app/templates` | Store and agent templates                                                  |
| `config`             | `/app/config`                  | `.env` (`/app/.env` is a link to it)                                       |
| `home`               | `/home/node`                   | Allowlists in `~/.config/nanoclaw`, and the `onecli` CLI in `~/.local/bin` |

The host container uses the host network. It runs as your user, in the `docker` group.
Agent mount paths are translated from `/app/...` to `NANOCLAW_STATE` (`NANOCLAW_HOST_PROJECT_ROOT`),
because the Docker daemon runs on the machine and not in the container.

## First start

Needs: Docker with the compose plugin, and [mise](https://mise.jdx.dev).

1. `cd deploy && mise trust`
2. `mise run init`. It makes the state folders and `deploy/.env` with a random database password. It never overwrites.
3. `mise run pull`
4. `mise run up`. The host starts. The first start pulls the agent image if it is missing.
5. Run the setup steps below.

If the images are private, run `docker login ghcr.io` first.

## Setup steps

Run each step one time. Every step runs in a one-off `nanoclaw` container.

| Task                                  | Command inside the container                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `mise run setup:onecli`               | `.claude/skills/add-onecli/scripts/setup.ts`, then sets `NANOCLAW_GATEWAY_PROVIDER=onecli`     |
| `mise run setup:codex`                | `setup/index.ts --step provider-auth codex`                                                    |
| `mise run setup:telegram <bot-token>` | `--step set-env -- --key TELEGRAM_BOT_TOKEN ...`, then `--step pair-telegram -- --intent main` |
| `mise run setup:agent -- <args>`      | `scripts/init-first-agent.ts <args>`                                                           |

Notes:

- `setup:onecli` uses OneCLI in remote mode (`NANOCLAW_ONECLI_API_HOST`).
  Setup downloads the `onecli` CLI to `state/home/.local/bin`. This is fine, because `home` is a persistent mount.
- Codex: the browser callback login does not work in a container. Use device pairing or an OpenAI API key.
- Telegram uses polling. No public address is needed. The pairing step needs the host to run.
- `setup:agent` example:
  `mise run setup:agent -- --channel telegram --user-id telegram:<id> --platform-id telegram:<id> --display-name "<name>"`
- Other tasks: `ps`, `logs [service]`, `restart`, `shell`, `ncl <args>`, `down`.

`mise run down` never removes volumes. Never run `docker compose down -v`. It deletes the OneCLI database.

## Update

1. Choose a tag. `latest`, or `sha-<short>` for an exact commit. Set `NANOCLAW_TAG` in the shell or in `mise.local.toml`.
2. `mise run pull`
3. `mise run up`

On start, the entrypoint stamps the upgrade marker when the package version changes.
State stays in `NANOCLAW_STATE`. Database migrations run when the host starts.

To test local code, run `mise run build:local`, then `NANOCLAW_TAG=local mise run up`.

## Backup

1. `mise run down` (or stop the `nanoclaw` container).
2. Copy the whole state folder: `tar czf nanoclaw-state.tgz -C deploy state`.
3. Back up the OneCLI volumes too (`onecli-pgdata`, `onecli-app-data`), for example with `pg_dump` from `onecli-db`.

The state folder contains secrets (`config/.env`). Keep the backup private.

## Second stack

Set a different `COMPOSE_PROJECT_NAME`, `NANOCLAW_STATE`, `NANOCLAW_INSTALL_ID`, `ONECLI_API_PORT` and `ONECLI_GATEWAY_PORT`
in `mise.local.toml` or the shell. Use a different `deploy/.env` password if you want. Volumes are named by project.

## Security

The host container has the Docker socket. Access to the socket is the same as root on the machine.
Run this stack only on a machine you trust. Do not expose the OneCLI console (`10254`) to a network.

## Fork notes

- This fork has the OneCLI, Telegram and Codex skills applied in trunk. Upstream expects a clean trunk.
- The upstream `Registry skills` workflow tests that clean-trunk rule. It is disabled in this fork (`gh workflow disable "Registry skills"`).
  Enable it again only on a branch without applied skills.
- The fork carries copies of the upstream `channels` and `providers` branches. `/add-<channel>` skills copy from `channels`.
  Refresh them after an upstream update:
  `git fetch upstream channels providers && git push origin upstream/channels:refs/heads/channels upstream/providers:refs/heads/providers`.
