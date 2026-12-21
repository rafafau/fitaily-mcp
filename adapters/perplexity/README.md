# Perplexity

Perplexity Computer imports the portable Agent Plugins ZIP directly. The same
ZIP is the adapter — there is no Perplexity-specific manifest.

## Import

1. Build the package:

   ```bash
   pnpm build:agent-plugin
   ```

2. In Perplexity, open **Plugins → Add custom → Upload plugin or skill**.
3. Upload `dist/fitaily-agent-plugin.zip`.
4. Open the plugin and select **Connect** next to the Fitaily connector.
5. Sign in to Fitaily and approve read-only or read-and-write access.
6. Type `/` in a Computer session and select the plugin.

## What Perplexity reads

- `plugin.json` at the ZIP root (or `.claude-plugin/plugin.json` /
  `.codex-plugin/plugin.json`).
- `skills/<name>/SKILL.md` for the six Fitaily skills.
- `mcp.json` at the ZIP root for the connector. It must contain an HTTPS `url`
  and a `type` of `streamable-http`, `http`, or `sse`.

Perplexity does **not** read OAuth fields from `mcp.json`. It discovers the
authorization server from the `401` challenge and
`/.well-known/oauth-protected-resource`, then uses DCR. Do not add
Perplexity-specific auth keys.

## Troubleshooting

- **Skills load, no connector**: confirm `mcp.json` is at the ZIP root and its
  `$schema` is exactly
  `https://agent-plugins.org/schemas/1.0.0/mcp.schema.json`. A wrong `$schema`
  makes Perplexity disable MCP while still importing skills.
- **Connector listed but not connected**: select **Connect** and finish OAuth.
- **No icon or website**: Perplexity takes both from the connector metadata
  (`initialize.websiteUrl` / `icons`). They appear only after the connector is
  imported.
- **GitHub import shows no connector**: commit and push `.claude-plugin/plugin.json`
  and `mcp.json` first. `dist/` is gitignored.
