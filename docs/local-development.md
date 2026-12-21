# Local development

Run the Fitaily MCP server on your machine. Requirements are listed in the
[README](../README.md#requirements).

## Start the server

```bash
git clone https://github.com/rafafau/fitaily-mcp.git
cd fitaily-mcp
corepack enable
pnpm install
cp .env.example .env      # set JWT_SECRET, FITAILY_API_URL and MCP_RESOURCE_URL
pnpm dev
```

Check that it is up:

```bash
curl -s http://localhost:3091/health
# {"success":true,"service":"fitaily","version":"0.5.0","timestamp":"…"}
```

## Call `/mcp` with a development token

`/mcp` needs a token minted for this resource. Create a short-lived one from your
local `.env` (Node reads the file itself; nothing is sourced into your shell):

```bash
node --env-file=.env -e "console.log(require('jsonwebtoken').sign(
  { userId: 'dev', scope: 'nutrition:read training:read progress:read', aud: process.env.MCP_RESOURCE_URL },
  process.env.JWT_SECRET,
  { expiresIn: '15m', algorithm: 'HS256' }
))"
```

Paste the printed token in place of `YOUR_TOKEN`:

```bash
curl -s http://localhost:3091/mcp \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{
        "protocolVersion":"2025-06-18","capabilities":{},
        "clientInfo":{"name":"curl","version":"0"}}}'
```
