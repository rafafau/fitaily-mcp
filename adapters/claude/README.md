# Claude

There are two different Claude clients.

## Claude.ai and Claude Desktop

Claude.ai custom connectors are configured in the UI, not by a portable file.

1. Open **Customize → Connectors → + Add → Add custom connector**.
2. Name it `Fitaily` and enter `https://mcp.fitaily.com/mcp`.
3. Leave the OAuth client fields empty unless your organization requires a
   pre-registered client. Fitaily supports OAuth discovery and DCR.
4. Sign in to Fitaily and choose read-only or read-and-write access.

A connector added to your Claude account is also available in Claude mobile and
desktop.

## Claude Code

Add the remote server with the CLI:

```bash
claude mcp add --transport http fitaily https://mcp.fitaily.com/mcp
```

Or merge [`claude-code.mcp.json`](claude-code.mcp.json) into `.mcp.json` /
`~/.claude.json`:

```json
{
  "mcpServers": {
    "fitaily": {
      "type": "http",
      "url": "https://mcp.fitaily.com/mcp"
    }
  }
}
```

Claude Code treats `streamable-http` as an alias for `http`. A `url` without a
`type` is read as a stdio server and skipped, so keep `"type": "http"`.

## OAuth

Claude Code starts the browser login when the server returns `401` with
`WWW-Authenticate: Bearer resource_metadata="…"`. No client ID or secret is
needed for the normal DCR flow. The `advanced settings` client fields in
Claude.ai are only for authorization servers that do not support DCR.

Do not put Claude-specific OAuth fields in the portable `mcp.json`.
