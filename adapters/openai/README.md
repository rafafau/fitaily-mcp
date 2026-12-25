# OpenAI / ChatGPT / Codex

Fitaily ships two ZIPs and one manual fallback. Pick exactly one:

| Client | Package | Why |
| --- | --- | --- |
| ChatGPT / Codex plugin import | `dist/fitaily-agent-plugin-openai.zip` | Adds OpenAI OAuth and presentation metadata |
| Perplexity and other strict Agent Plugins clients | `dist/fitaily-agent-plugin.zip` | Portable, no provider extensions |
| Client without ZIP import | Manual MCP server | Same endpoint, OAuth discovery |

## 1. Build the OpenAI variant

```bash
pnpm build:agent-plugin:openai   # -> dist/fitaily-agent-plugin-openai.zip
```

This ZIP is the portable package plus two OpenAI overlays:

- `mcp.json` gets `extensions["com.openai"].auth` with `type: "oauth"`,
  explicit `authorizationUrl`/`tokenUrl`/`registrationUrl` (all required by
  directory review; the last one because the client mode is DCR) and
  `client.mode: "dcr"` (see [`mcp.openai.json`](mcp.openai.json));
- `plugin.json` gets `extensions.com.openai.interface` with the logo, website,
  support page, privacy policy and terms (see
  [`plugin.extension.json`](plugin.extension.json)).

The portable `dist/fitaily-agent-plugin.zip` stays free of `extensions` so
Perplexity and other strict Agent Plugins clients keep working. Do not merge the
OpenAI overlay into the portable manifest.

## 2. Add the connector from the ZIP

1. Open **ChatGPT → Plugins → + → Add custom MCP server**.
2. Enter `https://mcp.fitaily.com/mcp`.
3. Choose OAuth and complete the Fitaily consent screen.
4. Create the plugin and add the bundled skills.

For a public listing, submit the OpenAI variant through the OpenAI plugin
portal. Workspace permissions may limit who can add a custom server.

If a ChatGPT or Codex build rejects the `extensions` field, import the portable
ZIP instead: Fitaily's OAuth discovery and DCR still work without the overlay.

## 3. Add the server manually

Clients that cannot import a ZIP can add the remote server directly:

```bash
codex mcp add fitaily --url https://mcp.fitaily.com/mcp
```

Or add the equivalent entry to the client's MCP config:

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

The skills are not installed by this path; only the 101 MCP tools are available.

## OAuth

Fitaily publishes protected-resource metadata and authorization-server metadata
and supports DCR, so the normal flow needs no client ID or secret in the
package. If OpenAI asks for a pre-registered client, enter it in the portal —
never in `plugin.json` or `mcp.json`.

## Presentation metadata

OpenAI-specific presentation belongs under `extensions.com.openai` in the
**`plugin/.claude-plugin/plugin.json`**, not in `mcp.json`. The OpenAI variant merges
[`plugin.extension.json`](plugin.extension.json), which supplies:

| Field | Value |
| --- | --- |
| `logo` / `composerIcon` | `./assets/logo.png` (packaged from `plugin/.claude-plugin/icon.png`) |
| `websiteURL` | `https://fitaily.com/mcp` |
| `supportURL` | `https://fitaily.com/contact` |
| `privacyPolicyURL` | `https://fitaily.com/privacy-policy/en` |
| `termsOfServiceURL` | `https://fitaily.com/terms-of-service/en` |

All four URLs are required for MCP review. Perplexity and other clients ignore
the `com.openai` namespace.

The bare `/privacy-policy` and `/terms-of-service` paths are client-side
redirects that render an empty shell for non-JS fetchers, so the manifest points
at the prerendered `/en` pages that ship full static HTML.

## Review test cases

`plugin.extension.json` also carries `extensions.com.openai.review.test_cases`
with five positive and three negative cases (scenario, prompt, expected tools,
expected result). OpenAI imports them into **Review information** and they are
read-only in the dashboard — edit the package and upload a new ZIP to change
them. Reviewer credentials go in the secure dashboard form, never in the ZIP.

## Do not put `extensions` inside the portable `mcpServers`

OpenAI documents `extensions["com.openai"].auth` inside an `mcpServers` entry,
but the Agent Plugins 1.0.0 MCP schema sets `additionalProperties: false`.
Packages that add it are rejected or the server is dropped (see
`openai/codex#53658`). That is why the overlay exists only in the OpenAI
variant; the portable `mcp.json` stays clean.

## Authentication types

| Need | Where to configure |
| --- | --- |
| OAuth with DCR (Fitaily default) | Nothing in the package; client discovers it |
| Pre-registered OAuth client | OpenAI portal, not the package |
| API key | Not supported by Fitaily MCP |
