# Meta AI

Meta AI does not import an Agent Plugins ZIP and has no portable OAuth field.
Integration goes through **Meta AI Connectors** and account linking, which is a
separate onboarding process.

## Status

Developer access is currently limited to the Meta AI early-access programme.
There is no adapter file in this repository because the configuration lives in
Meta Developer Center, not in the plugin package.

## What to prepare

1. Register the service in Meta Developer Center.
2. Add the Fitaily MCP endpoint `https://mcp.fitaily.com/mcp`.
3. Configure OAuth account linking against the existing Fitaily authorization
   server (`https://fitaily.com`).
4. Provide the privacy policy, terms and support contact used by the other
   listings.
5. Submit the connector for Meta review.

## What not to do

- Do not add Meta-specific OAuth fields to `mcp.json`.
- Do not create a separate MCP server for Meta. The same server and the same 83
  tools are used by every client.
- Do not commit client secrets. They belong in Meta Developer Center.

See the Meta AI Connectors documentation for the current early-access
requirements.
