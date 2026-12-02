# Gemini CLI

Gemini CLI does **not** import an Agent Plugins ZIP. It reads MCP servers from
`settings.json`, and Streamable HTTP uses `httpUrl` — not `url` (which selects
the legacy SSE transport).

## Read-only (recommended)

Merge the `mcpServers` object from
[`settings.read.json`](settings.read.json) into:

- `~/.gemini/settings.json` for every project, or
- `.gemini/settings.json` in one project.

```json
{
  "mcpServers": {
    "fitaily": {
      "httpUrl": "https://mcp.fitaily.com/mcp",
      "oauth": {
        "enabled": true,
        "scopes": ["nutrition:read", "training:read", "progress:read"]
      }
    }
  }
}
```

## Read and write

Use [`settings.read-write.json`](settings.read-write.json) only when you want
Gemini to log meals, water or workouts and change goals. Every write still asks
for confirmation in the chat before the tool is called.

## Authenticate

```bash
gemini mcp list
/mcp auth fitaily
```

Gemini CLI discovers the authorization server from the MCP `401` challenge and
`/.well-known/oauth-protected-resource`, then registers itself with DCR. You do
not need `clientId` or `clientSecret` for the normal flow.

If you already registered a client manually, Gemini also accepts `clientId`,
`clientSecret`, `authorizationUrl`, `tokenUrl`, `redirectUri` and `scopes`
inside `oauth`. Do not commit those values.

## Notes

- `oauth.enabled` is Gemini CLI-specific. It does not belong in the portable
  `mcp.json`.
- `authProviderType` defaults to `dynamic_discovery`; keep it unless you use
  Google credentials or service-account impersonation.
- Tokens are stored by Gemini CLI in `~/.gemini/mcp-oauth-tokens.json`.
