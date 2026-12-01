# Backend contract notes

The MCP server is a thin, stateless adapter over the Fitaily REST API. These
notes cover the few places where the backend semantics are not obvious from
the endpoint names.

## Ranges

- `GET /nutrition` is **half-open** (`[gte, lt)`), so the tool bumps `endDate`
  by one day before calling it. This is the only range with that behaviour.
- Activity, measurement and water ranges are inclusive on both ends.
- `GET /nutrition/stats` and `GET /activity/stats` take `startDate`/`endDate`
  and are inclusive.

## Recipe nutrition filters

`minCalories`, `maxCalories`, `minProtein`, `maxCarbs`, `minFat` and friends are
computed from ingredients, not stored on the recipe row. The backend therefore
scans the catalog before paginating: filters and `page` are applied in memory,
and `pagination.total` can be smaller than the number of rows scanned. Do not
assume a Prisma `where` clause can reproduce the result.

## Diet plans

- `POST /diet-plans/generate` replaces the active plan. The tool marks it
  `destructiveHint: true` for that reason.
- Generation needs at least three recipes in the user's library or in the
  public catalog; the public catalog alone is enough.
- Public diet-plan templates are read-only and exposed through
  `get_diet_plans?tab=discover`.

## Auth

- The backend is the OAuth 2.1 authorization server (PKCE + dynamic client
  registration) and mints HS256 access tokens for the MCP resource.
- Tokens carry `userId`, `client_id`, `scope`, `aud` and `jti`, and expire after
  15 minutes. They do **not** carry `iss` yet; the MCP server verifies `iss`
  only when it is present.
- Internal callers (for example the in-app coach) mint a five-minute token with the
  same user and tool scopes, persist its OAuth client/token identity, and call
  `tools/call` server-side. Mutating calls use the same confirmation endpoints as
  external clients; only the signed-in app session can approve them.
- Agent memory routes require an active MCP OAuth token with `agent:read` or
  `agent:write`; they derive ownership from that token rather than accepting a
  user id in the request.

## Dashboards and analytics

- Dashboard configuration is validated by the backend (`schemaVersion: 1`,
  registered metrics only, 1–20 widgets, 32 KB maximum). The MVP widget types
  are `metric`, `line_chart` and `bar_chart`; do not send executable markup or
  calculate analytics in an MCP tool.
- `POST /dashboards` requires a `clientRequestId` (1–128 characters). Reuse
  the same key and payload on retries; the backend returns the existing
  dashboard for an identical retry and a conflict if the key is reused with
  different content.
- `PUT /dashboards/:id` requires the current `expectedVersion`. Updates use a
  conditional version write, so concurrent edits fail with a conflict instead
  of overwriting newer data.
- Analytics and correlations are computed by the backend shared with the web
  renderer. Dashboard data includes `fetchedAt` and the resolved date range.
