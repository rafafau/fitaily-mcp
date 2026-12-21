# Quickstart

Fitaily MCP is **one remote server** at `https://mcp.fitaily.com/mcp`. Pick your
platform below — every section is self-contained. Authentication is discovered
automatically (OAuth 2.1 + PKCE + dynamic client registration), so you never need a
client ID or secret.

> **Read-only by default.** You choose read-only or read-and-write on the Fitaily
> consent screen. An explicit “add/log this” request is saved after any missing details
> are supplied; passive mentions, edits and deletes are confirmed in the chat first.

---

## ChatGPT

> **Install the published plugin:** [Open Fitaily in the ChatGPT plugin directory](https://chatgpt.com/plugins/plugin_asdk_app_6b101581e5f081919c99038651e06144),
> install it, then connect the Fitaily connector and sign in. The manual custom-server
> steps below are a fallback for workspaces where the plugin is not listed.
>
> **Claude:** [Open Fitaily in the Claude plugin directory](https://claude.ai/plugins/id/2b551263-3df8-4475-85f4-f54a8b5a6018%40anthropic-plugin-directory?via=directory) and install it there.

### iPhone / iPad (ChatGPT app)

1. Open ChatGPT → **Plugins** → **Add** → **Add custom MCP server**.
2. Fill in the form:
   - **Name**: `Fitaily app`
   - **Description**: e.g. `Nutrition, training and body progress from your Fitaily account.`
   - **Connection**: `Server URL`
   - **URL**: `https://mcp.fitaily.com/mcp`
   - **Authentication**: `OAuth`
3. Read the **“Custom MCP servers introduce risk”** warning, tick **I understand and
   want to continue**, then tap **Create as a plugin**.
4. On the **Fitaily app** dialog, tap **Connect Fitaily app**.
5. You are redirected to `fitaily.com`. Sign in (Google / Apple / e-mail + password)
   and approve access. The Fitaily dashboard loads, then you return to ChatGPT.
6. Back in **Plugins**, the integration is listed. Open it and tap **Try in chat**.

> **Why the icon looks generic.** Adding a *custom MCP server* by URL only carries the
> connection — ChatGPT shows its default plug icon, **“Website Unavailable”** and **“No
> description”**. The Fitaily logo, description, category and website come from the published
> [ChatGPT plugin](https://chatgpt.com/plugins/plugin_asdk_app_6b101581e5f081919c99038651e06144).
> The MCP connection works the same either way.

### Web (Business / Enterprise / Edu)

Custom MCP servers are available on **Business** and **Enterprise/Edu** workspaces and are
configured on the web. Open **Plugins → + → Add custom MCP server**, enter
`https://mcp.fitaily.com/mcp`, configure OAuth, review the warning and create the plugin.
Workspace permissions may limit who can add it. See
[OpenAI's setup guide](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt).

---

## Claude

### Claude.ai (web, desktop, mobile)

Open [Claude](https://claude.ai/customize/connectors) → **Customize → Connectors → + Add →
Add custom connector**. Name it `Fitaily`, enter `https://mcp.fitaily.com/mcp`, then sign in
to Fitaily and choose read-only or read-and-write access. A connector added to your Claude
account is also available in Claude mobile and desktop.

### Claude Code

```bash
claude mcp add --transport http fitaily https://mcp.fitaily.com/mcp
```

Or add to `.mcp.json`:

```json
{
  "mcpServers": {
    "fitaily": { "type": "http", "url": "https://mcp.fitaily.com/mcp" }
  }
}
```

### Claude Desktop

Add the remote connector through your Claude account’s **Customize → Connectors** page;
remote connectors are managed there rather than through `claude_desktop_config.json`.

---

## Perplexity

Import the portable Agent Plugins package (`fitaily-agent-plugin.zip`, a release asset) as a
plugin. After import, connect the Fitaily connector and complete
the OAuth consent screen once — importing the plugin does **not** log you in.

---

## Gemini CLI

Add the server to your `settings.json` (full read-only file:
[`adapters/gemini/settings.read.json`](../adapters/gemini/settings.read.json)):

```json
{
  "mcpServers": {
    "fitaily": {
      "httpUrl": "https://mcp.fitaily.com/mcp",
      "oauth": {
        "enabled": true,
        "scopes": [
          "nutrition:read",
          "training:read",
          "progress:read",
          "analytics:read",
          "dashboards:read",
          "agent:read"
        ]
      },
      "timeout": 60000
    }
  }
}
```

---

## Cursor / VS Code

```json
{
  "mcpServers": {
    "fitaily": { "type": "http", "url": "https://mcp.fitaily.com/mcp" }
  }
}
```

---

## OpenCode

```json
{
  "mcp": {
    "fitaily": { "type": "remote", "url": "https://mcp.fitaily.com/mcp", "enabled": true }
  }
}
```

---

## Try it

- “Review my meals and nutrition today.”
- “Find a Fitaily food entry for this meal and prepare it for my log.”
- “Summarize my training and body progress this week.”

## Verify it works

After connecting, ask a read-only question such as **“How many calories did I eat today?”**.
If the assistant answers with your own data, both OAuth and the MCP tools are working. If it
asks you to sign in again, finish the Fitaily consent screen once more.

During OAuth the client registers itself dynamically and receives an access token whose `aud`
must equal `MCP_RESOURCE_URL`; a mismatch is rejected with `403 Token audience mismatch`.

See the [Fitaily MCP guide](https://fitaily.com/mcp),
[privacy policy](https://fitaily.com/privacy-policy) and
[terms of service](https://fitaily.com/terms-of-service). Support:
[info@fitaily.com](mailto:info@fitaily.com).