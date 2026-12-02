# Client adapters

Fitaily runs **one MCP server and one OAuth authorization server**. Clients differ
only in how they are configured, so this directory keeps one adapter per client
instead of forking the server.

The portable Agent Plugins package (`plugin.json`, `mcp.json`, `skills/`,
`assets/`) is the adapter for every client that can import Agent Plugins. The
files here are setup helpers for clients that need their own configuration
format or a manual onboarding step.

| Client | Mechanism | Adapter |
| --- | --- | --- |
| Perplexity | Agent Plugins ZIP + MCP OAuth discovery | [`perplexity/`](perplexity/README.md) |
| OpenAI / ChatGPT / Codex | OpenAI variant ZIP with `extensions.com.openai` | [`openai/`](openai/README.md) |
| Claude.ai | Custom connector in the UI | [`claude/`](claude/README.md) |
| Claude Code | `.mcp.json` / `claude mcp add`, OAuth discovery | [`claude/claude-code.mcp.json`](claude/claude-code.mcp.json) |
| Gemini CLI | `settings.json` with `httpUrl` + `oauth` | [`gemini/`](gemini/README.md) |
| Meta AI | Separate Meta AI Connectors onboarding | [`meta/`](meta/README.md) |

## Rules

- **One server.** Do not deploy a per-client MCP server. Every adapter points at
  `https://mcp.fitaily.com/mcp`.
- **Portable files stay portable.** `mcp.json` must keep the Agent Plugins 1.0.0
  schema and must not contain provider-specific OAuth fields. Provider
  extensions belong in the client's own adapter or in `plugin.json`
  `extensions`.
- **No secrets in this repository.** Client IDs and secrets belong in the
  client's UI or a local, untracked settings file. Fitaily supports OAuth
  discovery and dynamic client registration (DCR), so most clients need no
  client ID at all.
- **Adapters are not shipped in the plugin ZIP.** `scripts/build-agent-plugin.mjs`
  excludes `adapters/`; the ZIP contains only the portable package.
- **Read-only by default.** Adapters request `*:read` scopes. Add `*:write`
  scopes only when the user explicitly wants write access.
