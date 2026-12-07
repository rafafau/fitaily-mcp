# Fitaily MCP

[![CI](https://github.com/rafafau/fitaily-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/rafafau/fitaily-mcp/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)](package.json)

Remote [Model Context Protocol](https://modelcontextprotocol.io) server that exposes the
Fitaily nutrition, training, progress, dashboard and agent-memory APIs as **86 tools** over Streamable HTTP.

> **ChatGPT plugin:** [open Fitaily in the ChatGPT plugin directory](https://chatgpt.com/plugins/plugin_asdk_app_6b101581e5f081919c99038651e06144).
> Install it, connect the Fitaily connector and sign in. No manual MCP setup needed.

## Connect in 30 seconds

Fitaily MCP is one remote server at `https://mcp.fitaily.com/mcp`. Pick your platform in
the [quickstart](docs/quickstart.md):

| Platform                | Section                                             |
| ----------------------- | --------------------------------------------------- |
| ChatGPT (iOS app / web) | [quickstart → ChatGPT](docs/quickstart.md#chatgpt)  |
| Claude (web / Code / Desktop) | [quickstart → Claude](docs/quickstart.md#claude) |
| Perplexity              | [quickstart → Perplexity](docs/quickstart.md#perplexity) |
| Gemini CLI              | [quickstart → Gemini CLI](docs/quickstart.md#gemini-cli) |
| Cursor / VS Code / OpenCode | [quickstart → Cursor / VS Code](docs/quickstart.md#cursor--vs-code) |

Read-only by default; explicit “add/log this” requests are saved directly, edits and deletes are confirmed in the chat.

---

> **Companion server.** Fitaily MCP has no database and no business logic of its own: every
> tool calls the Fitaily REST API with the user's OAuth token. You need a running Fitaily
> backend, the same `JWT_SECRET`, and an OAuth client (ChatGPT, Claude, Cursor, OpenCode…).
> It is not a standalone fitness tracker.

---

## What it is

- **Stateless.** One `McpServer` + transport per request; no sessions, no cache, no storage.
- **OAuth 2.1 (PKCE).** The Fitaily backend is the authorization server; this process only
  verifies HS256 access tokens (audience, scopes, expiry).
- **Scoped access.** Every tool checks a `*:read` or `*:write` scope before calling the
  backend; writes are annotated as `write`/`destructive` and blocked until the user
  approves the exact operation in Fitaily.
- **Thin.** Backend failures are classified as unauthorized (`401`/`403`) or
  unreachable/error (`502`) and returned as short tool errors; response bodies are never
  forwarded to the model.
- **Structured results.** Every tool declares an `outputSchema` and returns the same JSON in
  `structuredContent` and in `content[0].text`, so typed clients can parse results while
  text-only clients keep working.

## What it is not

- Not a medical device and not medical advice. It reports what the user logged.
- Not a data store: nothing is persisted, cached or written to disk.
- Not a replacement for the Fitaily REST API — the API remains the source of truth.

## Requirements

| Requirement     | Notes                                                         |
| --------------- | ------------------------------------------------------------- |
| Node.js 24+     | matches the package engine and Docker image                   |
| pnpm 10+        | `corepack enable` is enough                                   |
| Fitaily backend | must expose `/api/oauth/*` and accept the shared `JWT_SECRET` |
| OAuth client    | any MCP client that supports remote HTTP + OAuth discovery    |

## Self-hosting and local development

```bash
git clone https://github.com/rafafau/fitaily-mcp.git
cd fitaily-mcp
corepack enable
pnpm install
cp .env.example .env      # set JWT_SECRET, FITAILY_API_URL and MCP_RESOURCE_URL
pnpm dev
```

```bash
curl -s http://localhost:3091/health
# {"success":true,"service":"fitaily","version":"0.5.0","timestamp":"…"}
```

To exercise `/mcp` locally you need a token minted for this resource. Load the same
`.env` in your shell and create a short-lived development token:

```bash
set -a; . ./.env; set +a
TOKEN=$(node -e "console.log(require('jsonwebtoken').sign(
  { userId: 'dev', scope: 'nutrition:read training:read progress:read', aud: process.env.MCP_RESOURCE_URL },
  process.env.JWT_SECRET,
  { expiresIn: '15m', algorithm: 'HS256' }
))")

curl -s http://localhost:3091/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{
        "protocolVersion":"2025-06-18","capabilities":{},
        "clientInfo":{"name":"curl","version":"0"}}}'
```

## Connect a client

The public endpoint is `https://mcp.fitaily.com/mcp`; locally it is
`http://localhost:3091/mcp`. Authentication is discovered automatically through
`/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`.

Exact, copy-paste configuration for Claude Code, Cursor / VS Code, OpenCode and Gemini CLI
lives in the [quickstart](docs/quickstart.md). During OAuth the client registers itself
dynamically, opens the Fitaily consent screen and receives an access token whose `aud` must
equal `MCP_RESOURCE_URL`; a mismatch is rejected with `403 Token audience mismatch`.

## Install as an Agent Plugin (Perplexity, ChatGPT, Claude, Gemini CLI)

The repository ships a portable [Agent Plugins 1.0.0](https://agent-plugins.org/specification)
package that bundles the MCP connection and the Fitaily skills.

**Get the packages:**

| Client | How to install |
| --- | --- |
| ChatGPT | [Open Fitaily in the ChatGPT plugin directory](https://chatgpt.com/plugins/plugin_asdk_app_6b101581e5f081919c99038651e06144) |
| Perplexity, Claude, Gemini CLI, other clients | [fitaily-agent-plugin.zip](https://github.com/rafafau/fitaily-mcp/releases/latest/download/fitaily-agent-plugin.zip) |

The OpenAI ZIP (`fitaily-agent-plugin-openai.zip`) is the submission package used to publish the ChatGPT plugin; end users install from the plugin directory above. Or build both locally:

```bash
pnpm build:agent-plugin          # -> dist/fitaily-agent-plugin.zip (portable)
pnpm build:agent-plugin:openai   # -> dist/fitaily-agent-plugin-openai.zip (OpenAI)
```

The ZIP contains only distribution files — `plugin.json`, `mcp.json`, `skills/<name>/SKILL.md`
and `assets/` — never server source, tests, `.env`, tokens or adapters. The build validates
both manifests against the 1.0.0 schemas and enforces the Perplexity limits (≤ 32 skills,
≤ 1000 files, ≤ 20 MB unpacked).

The OpenAI variant adds `extensions.com.openai.interface` (logo, website, privacy, terms)
to `plugin.json` and `extensions["com.openai"].auth` (OAuth + DCR) to `mcp.json`. The
portable ZIP stays free of provider extensions, because the Agent Plugins MCP schema
rejects unknown server fields.

Verify a package, and optionally the live endpoint/OAuth discovery:

```bash
pnpm verify:agent-plugin --live
pnpm verify:agent-plugin:openai --live
```

`--live` checks the four public listing URLs, performs a real DCR registration,
probes `authorize` (accepts 200/302/303) and rejects an unknown code at `token`.
It creates one public OAuth client per run; reuse it with
`FITAILY_VERIFY_CLIENT_ID=mcp_…` to avoid new rows.

A full login → token → protected tool test is opt-in:

```bash
FITAILY_VERIFY_EMAIL=… FITAILY_VERIFY_PASSWORD=… \
  pnpm verify:agent-plugin --live --e2e
```

Use a dedicated test account, not a personal one. The test client must allow
`FITAILY_VERIFY_REDIRECT_URI` (default `https://example.com/fitaily-verify/callback`).

**ChatGPT**: install [Fitaily from the plugin directory](https://chatgpt.com/plugins/plugin_asdk_app_6b101581e5f081919c99038651e06144). **Perplexity / Claude / Gemini CLI**: import the portable `fitaily-agent-plugin.zip` (or the GitHub repo) as a plugin/connector. The package declares the remote `streamable-http` server at `https://mcp.fitaily.com/mcp` with no fixed headers.

**Installing the plugin does not log you in.** After import, connect the Fitaily connector
and complete the OAuth consent screen once; the client discovers the authorization server
and registers itself dynamically (DCR). Grant only the scopes you need — reads work with
`*:read`, writes require `*:write`; saving an entry you explicitly asked to add happens directly, while edits and deletes are confirmed in the agent.

## Client adapters

There is **one MCP server and one OAuth authorization server**. Clients differ only in
how they are configured, so per-client setup lives in [`adapters/`](adapters/README.md)
and is excluded from the plugin ZIP.

| Client | Configuration |
| --- | --- |
| Perplexity | Import the Agent Plugins ZIP; OAuth discovery |
| OpenAI / ChatGPT / Codex | Install from the ChatGPT plugin directory; OAuth discovery |
| Claude.ai | Custom connector in the UI |
| Claude Code | `claude mcp add --transport http` or `.mcp.json` |
| Gemini CLI | `settings.json` with `httpUrl` + `oauth` |
| Meta AI | Separate Meta AI Connectors onboarding |

Do not add provider-specific OAuth fields to the portable `mcp.json`; it must keep the
Agent Plugins 1.0.0 schema. Client secrets never belong in this repository.

## Configuration

| Variable               | Required         | Default                       | Purpose                                                                                      |
| ---------------------- | ---------------- | ----------------------------- | -------------------------------------------------------------------------------------------- |
| `JWT_SECRET`           | ✅               | —                             | Verifies HS256 access tokens. Must equal the backend value. `/mcp` returns `500` without it. |
| `MCP_RESOURCE_URL`     | ✅ in production | `https://mcp.fitaily.com/mcp` | Public endpoint URL **and** expected token audience. No trailing slash.                      |
| `FITAILY_API_URL`      | ✅               | `http://localhost:3001/api`   | Base URL of the REST API, including `/api`.                                                  |
| `OAUTH_ISSUER`         | ✅               | `https://fitaily.com`         | Authorization server issuer, used in discovery documents and the optional `iss` check.       |
| `PORT`                 |                  | `3091`                        | HTTP port.                                                                                   |
| `CORS_ORIGIN`          |                  | `*`                           | `*` or a comma-separated origin allowlist.                                                   |
| `TRUST_PROXY`          |                  | `1`                           | Reverse-proxy hops for client IP + `req.protocol` (one proxy/tunnel hop by default). Set `false` when directly exposed. |
| `MCP_BODY_LIMIT`       |                  | `1mb`                         | Max JSON body for `POST /mcp`.                                                               |
| `RATE_LIMIT_WINDOW_MS` |                  | `60000`                       | Rate-limit window per IP.                                                                    |
| `RATE_LIMIT_MAX`       |                  | `10000`                       | Shared-host ceiling per source IP on `/mcp`; set high enough for hosted MCP clients.          |
| `MCP_USER_RATE_LIMIT_MAX` |               | `300`                         | Authenticated requests per window per Fitaily user.                                           |
| `ACCESS_LOG`           |                  | `true`                        | `false` disables the method/path/status access log.                                          |

## Authentication and scopes

Tokens are HS256 JWTs with `userId`, `client_id`, `scope`, `aud`, `jti` and a 15-minute TTL.
The server pins `HS256`, checks `aud`, and verifies `iss` when the claim is present.

| Scope             | Unlocks                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `nutrition:read`  | meals, foods, water, recipes, diet plans, pantry, profile                                                                |
| `nutrition:write` | log/edit/delete meals and water, change goals, recipe CRUD, diet-plan generate/activate/extend, fridge and shopping list |
| `training:read`   | activities, plans, workout templates, exercise catalog, strength stats                                                   |
| `training:write`  | `log_activity`, workout template create/update/delete                                                                    |
| `progress:read`   | measurements, goals, aggregates, trends, forecasts                                                                       |
| `progress:write`  | add/update measurements and goals                                                                                        |
| `analytics:read`  | metric registry, trends, comparisons and correlations                                                                    |
| `dashboards:read` | list and read the user's private dashboards and widget data                                                               |
| `dashboards:write` | create, update and delete the user's private dashboards                                                                  |
| `agent:read`      | list the user's saved agent preferences and context                                                                       |
| `agent:write`     | save/update/delete agent-memory entries                                                                                   |

A `401` response carries `WWW-Authenticate: Bearer resource_metadata="…"` so clients can
find the authorization server. Missing scopes return `403 Missing scope: <scope>`.

**Writes follow how you phrase the request.** An explicit request to add something (“add
this meal to Fitaily”, “log 500 ml of water”) is consent: the assistant asks only for
missing details (portion, meal type, macros) and then calls the tool. A passive mention (“I
had eggs for breakfast”) is treated as a proposal — the assistant asks what is missing and
saves only after you agree. Edits, deletes and replacements are always confirmed before
they run, and the handler executes immediately once called. The write scopes
(`nutrition:write`, `training:write`, `progress:write`, `dashboards:write`, `agent:write`)
are still required at sign-in. See the [agents and confirmations guide](https://fitaily.com/docs/agents/en).

## Tools

Full reference with scopes and read/write/destructive labels: **[docs/tools.md](docs/tools.md)**.

| Group             | Tools | Highlights                                                             |
| ----------------- | ----- | ---------------------------------------------------------------------- |
| Nutrition         | 8     | today's totals, meal history, goals, meal suggestions, meal CRUD       |
| Foods             | 6     | catalog search, barcode lookup and personal product CRUD               |
| Water             | 3     | history, log, delete                                                   |
| Recipes           | 13    | public catalog, tags, favorites, ratings, CRUD, “fit remaining macros” |
| Diet plans        | 5     | list, detail, generate, activate, extend                               |
| Training          | 8     | history, plans, cardio logging, workout template CRUD                  |
| Exercise catalog  | 2     | search, detail                                                         |
| Strength stats    | 3     | personal records, exercise history, muscle activation                  |
| Progress          | 6     | summary, measurements, goals                                           |
| Stats             | 7     | nutrition/activity/measurement aggregates, history, trend, forecast    |
| Profile           | 3     | profile, coach plan, dashboard summary                                 |
| Fridge & shopping | 6     | fridge items, shopping list                                            |
| Analytics         | 5     | metric registry, trends, comparisons, correlations                     |
| Dashboards        | 5     | private dashboard CRUD and widget data                                 |
| Agent memory      | 3     | list, upsert and delete saved preferences/context                      |

## Architecture

```
client ──OAuth token──▶ POST /mcp
                         ├─ rate limit (per IP)
                         ├─ verify JWT (HS256, aud, scopes)
                         ├─ parse JSON (max 1 MB)
                         ├─ new McpServer + tools bound to the token
                         └─ fetch FITAILY_API_URL/... (10–15 s timeout)
```

- One server/transport per request: safe to run multiple replicas, no sticky sessions.
- No database, no queue, no disk writes; rate-limit counters live in process memory.
- Pending write payloads are stored by the Fitaily backend, not this MCP process, so the
  user can review the exact operation. The payload is cleared after a decision, use or
  expiry cleanup; a minimal audit record remains.
- The backend body is never returned to the model — only a stable status and a generic
  message, so an internal error cannot leak data or HTML.
- Backend quirks worth knowing before changing tools: [docs/backend-contract.md](docs/backend-contract.md).

## Development

```bash
pnpm dev             # tsx dev server on :3091 (loads .env when present)
pnpm test            # vitest (unit + HTTP integration)
pnpm typecheck       # src + tests
pnpm lint            # eslint 10 + typescript-eslint
pnpm format          # prettier
pnpm build           # tsc → dist/
pnpm validate:skills # SKILL.md frontmatter + tool names
```

```
src/
  api/         fetch wrapper for the Fitaily API
  auth/        JWT verification + scope checks
  schemas/     zod input schemas shared by all tools
  tools/       one file per domain (86 tools)
  config.ts    env parsing
  server.ts    express app, OAuth discovery, /mcp
tests/         vitest + supertest
docs/          tool reference and backend contract
skills/        agent skills that teach clients how to use the tools
templates/     skill template (not published as a skill)
```

New skills start from `templates/skill/SKILL.md` copied to
`skills/<lowercase-kebab-name>/SKILL.md`. The template lives outside `skills/`
so GitHub importers do not treat it as a skill.

**Adding or renaming a tool**

1. Add the zod schema in `src/schemas/common.ts`.
2. Register it in `src/tools/<domain>.ts` with a description that says when to call it,
   `annotations`, and the matching `requireScope`.
3. Add the row to `docs/tools.md` (the docs test fails otherwise).
4. Add or update a test in `tests/tools.test.ts` and, if it is a new workflow, a skill.
5. Run `pnpm lint && pnpm typecheck && pnpm test`.

## Self-hosting

```bash
docker build -t fitaily-mcp .
docker run --rm -p 3091:3091 --env-file .env fitaily-mcp
```

`docker-compose.yml` next to the backend:

```yaml
services:
  mcp:
    build: .
    env_file: .env
    restart: unless-stopped
    ports:
      - "3091:3091"
    # Same private network as the backend; FITAILY_API_URL can then use
    # http://backend:3001/api instead of a public hostname.
    networks:
      - fitaily

networks:
  fitaily:
    external: true
```

Put a TLS-terminating reverse proxy or tunnel in front of it and keep
`TRUST_PROXY=1`; the container runs as the unprivileged `node` user and exposes a
`HEALTHCHECK` against `/health`.

## Privacy and data handling

- The MCP server does not persist user records, prompts, tool results, tokens, or request bodies. It has no database or disk cache.
- By default, its access log records HTTP method, path, status, and request duration only. It does not include user IDs, OAuth tokens, prompts, or tool results; set `ACCESS_LOG=false` to disable it.
- Health and training data pass through the MCP process in memory to and from the Fitaily API for each request. The connected assistant receives the data returned for the user's request; the assistant provider's own privacy and retention terms also apply.
- The Fitaily backend stores account data under the [Fitaily Privacy Policy](https://fitaily.com/privacy-policy). OAuth access tokens last 15 minutes; refresh tokens last 30 days and rotate when used. Users can revoke an assistant's access in Fitaily's **Settings → AI Integrations**.
- Rate-limit counters are held in memory and disappear on restart.

## Security

Please report vulnerabilities privately — see [SECURITY.md](SECURITY.md). Do not open a
public issue for a suspected token leak or auth bypass.

Operational notes:

- `JWT_SECRET` is shared with the backend. Rotating it invalidates every outstanding token.
- Tokens are bearer credentials: never log them, never put them in a URL.
- Keep `MCP_RESOURCE_URL` exact; a trailing slash or wrong scheme breaks the audience check.
- The default IP ceiling is intentionally high because hosted clients can share egress IPs. The authenticated per-user limit is 300 requests per minute; tune both limits for your deployment.

## Design decisions

- **Generic `outputSchema`.** Every tool advertises `outputSchema: { type: "object" }` rather than 80
  per-tool field schemas. Tools return trimmed, purpose-built projections, and the real consumer benefit
  is `structuredContent` mirroring `content[0].text`. A per-tool schema would duplicate projections and
  break when the backend adds fields.
- **No streaming progress notifications.** Every call is a single backend round-trip (typically
  100–800 ms). If a future tool (e.g. AI diet plan generation) needs minutes, progress notifications
  can be added then without changing today's clients.
- **ESM modules.** The package is `"type": "module"` and compiled with `module: NodeNext`. This matches
  the modern Node/MCP ecosystem; the Docker image builds the TypeScript inside the container and ships
  only `dist/`.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the local
loop and the tool checklist.

## License

[Apache License 2.0](LICENSE) © 2026 Rafal Sipiatowski. See [NOTICE](NOTICE) for the
attribution notice. The license includes an express patent grant; modified files must carry
prominent change notices when redistributed.

Fitaily is a trademark of its owner. This repository is an independent integration; the
Fitaily backend and mobile apps are not part of it.
