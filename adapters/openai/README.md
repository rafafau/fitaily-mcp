# OpenAI / ChatGPT / Codex

ChatGPT and Codex import the portable Agent Plugins ZIP. The MCP connection is
declared once in `mcp.json` and authenticated with OAuth discovery.

## Add the connector

1. Open **ChatGPT → Plugins → + → Add custom MCP server**.
2. Enter `https://mcp.fitaily.com/mcp`.
3. Choose OAuth and complete the Fitaily consent screen.
4. Create the plugin and add the bundled skills.

For a public listing, submit the same remote HTTPS endpoint through the OpenAI
plugin portal. Workspace permissions may limit who can add a custom server.

## OAuth

Fitaily publishes protected-resource metadata and authorization-server metadata
and supports DCR, so the normal flow needs no client ID or secret in the
package. If OpenAI asks for a pre-registered client, enter it in the portal —
never in `plugin.json` or `mcp.json`.

## Presentation metadata

OpenAI-specific presentation belongs under `extensions.com.openai` in the
**root `plugin.json`**, not in `mcp.json`. Merge
[`plugin.extension.json`](plugin.extension.json) into the manifest when you
prepare an OpenAI listing:

```json
{
  "extensions": {
    "com.openai": {
      "interface": {
        "displayName": "Fitaily",
        "logo": "./assets/logo.png"
      }
    }
  }
}
```

Perplexity and other clients ignore the `com.openai` namespace.

## Do not put `extensions` inside `mcpServers`

OpenAI documents `extensions["com.openai"].auth` inside an `mcpServers` entry,
but the Agent Plugins 1.0.0 MCP schema sets `additionalProperties: false`.
Packages that add it are rejected or the server is dropped (see
`openai/codex#53658`). Fitaily uses standard OAuth discovery, so the portable
`mcp.json` stays clean.

## Authentication types

| Need | Where to configure |
| --- | --- |
| OAuth with DCR (Fitaily default) | Nothing in the package; client discovers it |
| Pre-registered OAuth client | OpenAI portal, not the package |
| API key | Not supported by Fitaily MCP |
