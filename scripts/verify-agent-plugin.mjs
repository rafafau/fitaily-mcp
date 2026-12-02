#!/usr/bin/env node
/**
 * Verifies a built Agent Plugins ZIP, and optionally the live MCP discovery flow.
 *
 *   pnpm verify:agent-plugin                 # portable ZIP
 *   pnpm verify:agent-plugin --live          # + endpoint/OAuth discovery
 *   pnpm verify:agent-plugin:openai          # OpenAI variant
 *   pnpm verify:agent-plugin:openai --live   # OpenAI variant + live flow
 *
 * This does not import the plugin into Perplexity; it proves the package and the
 * public server satisfy the contract Perplexity relies on.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const openai = args.includes("--openai");
const live = args.includes("--live");
const file = join(ROOT, "dist", openai ? "fitaily-agent-plugin-openai.zip" : "fitaily-agent-plugin.zip");
const MCP_URL = "https://mcp.fitaily.com/mcp";

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });

function zipEntries() {
  return execFileSync("unzip", ["-Z1", file], { encoding: "utf8" }).trim().split("\n");
}

function zipJson(entry) {
  return JSON.parse(execFileSync("unzip", ["-p", file, entry], { encoding: "utf8" }));
}

function verifyPackage() {
  check("ZIP exists", existsSync(file), file);
  if (!existsSync(file)) return;
  const entries = zipEntries();
  for (const required of ["plugin.json", "mcp.json", "assets/logo.png"]) {
    check(`contains ${required}`, entries.includes(required));
  }
  const skills = entries.filter((entry) => /^skills\/[^/]+\/SKILL\.md$/.test(entry));
  check("contains at least 6 skills", skills.length >= 6, `${skills.length} skills`);
  check("contains no dev files", !entries.some((entry) => /^(src|tests|scripts|docs|adapters)\//.test(entry)));

  const plugin = zipJson("plugin.json");
  const mcp = zipJson("mcp.json");
  const server = mcp.mcpServers?.fitaily;
  check(
    "plugin.json uses the canonical schema",
    plugin.$schema === "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
  );
  check(
    "mcp.json uses the canonical schema",
    mcp.$schema === "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  );
  check("server is streamable-http", server?.type === "streamable-http");
  check("server URL is correct", server?.url === MCP_URL, server?.url ?? "missing");

  if (openai) {
    const auth = server?.extensions?.["com.openai"]?.auth;
    check("OpenAI auth is OAuth", auth?.type === "oauth");
    check("OpenAI client uses DCR", auth?.client?.mode === "dcr");
    check("OpenAI auth has no secrets", !/clientSecret|client_secret|apiKey/i.test(JSON.stringify(auth ?? {})));
    check(
      "OpenAI interface links the logo",
      plugin.extensions?.["com.openai"]?.interface?.logo === "./assets/logo.png",
    );
  } else {
    check("portable mcp.json has no provider extensions", server?.extensions === undefined);
  }
}

async function verifyLive() {
  const init = await fetch(MCP_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "fitaily-verify", version: "1.0.0" },
      },
    }),
  });
  const challenge = init.headers.get("www-authenticate") ?? "";
  check("unauthenticated /mcp returns 401", init.status === 401, String(init.status));
  check("401 advertises resource metadata", /resource_metadata="https:\/\//.test(challenge), challenge);

  const prmUrl = challenge.match(/resource_metadata="([^"]+)"/)?.[1];
  if (!prmUrl) return;
  const prm = await (await fetch(prmUrl)).json();
  check("protected resource metadata has resource", prm.resource === MCP_URL, prm.resource);
  const issuer = prm.authorization_servers?.[0];
  check("protected resource metadata has an issuer", typeof issuer === "string", issuer ?? "missing");
  if (!issuer) return;

  const asUrl = new URL("/.well-known/oauth-authorization-server", issuer).toString();
  const as = await (await fetch(asUrl)).json();
  check("authorization server metadata has authorize endpoint", typeof as.authorization_endpoint === "string");
  check("authorization server metadata has token endpoint", typeof as.token_endpoint === "string");
  check("authorization server metadata supports DCR", typeof as.registration_endpoint === "string");
  check("authorization server supports PKCE S256", (as.code_challenge_methods_supported ?? []).includes("S256"));
}

verifyPackage();
if (live) await verifyLive();

let failed = 0;
for (const { name, ok, detail } of results) {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}
if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log(`\nall ${results.length} checks passed (${openai ? "openai" : "portable"}${live ? ", live" : ""})`);
