#!/usr/bin/env node
/**
 * Verifies a built Agent Plugins ZIP, and optionally the live MCP/OAuth flow.
 *
 *   pnpm verify:agent-plugin                    # portable ZIP
 *   pnpm verify:agent-plugin --live             # + discovery, DCR, public URLs
 *   pnpm verify:agent-plugin --live --e2e       # + real login → token → MCP tool
 *   pnpm verify:agent-plugin:openai --live      # OpenAI variant + live flow
 *
 * `--live` performs a real Dynamic Client Registration, probes the
 * authorization and token endpoints, and checks the four public listing URLs.
 * It creates one public (secret-less) OAuth client per run unless
 * `FITAILY_VERIFY_CLIENT_ID` points at a dedicated test client.
 *
 * `--e2e` additionally logs in with a test account and calls a protected MCP
 * tool. It needs:
 *   FITAILY_VERIFY_EMAIL
 *   FITAILY_VERIFY_PASSWORD
 *   FITAILY_VERIFY_CLIENT_ID   (optional; otherwise a client is registered)
 *   FITAILY_VERIFY_REDIRECT_URI (optional; must be registered on that client)
 *
 * This does not import the plugin into Perplexity; it proves the package and the
 * public server satisfy the contract the clients rely on.
 */
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const openai = args.includes("--openai");
const live = args.includes("--live");
const e2e = args.includes("--e2e");
const file = join(ROOT, "dist", openai ? "fitaily-agent-plugin-openai.zip" : "fitaily-agent-plugin.zip");
const MCP_URL = "https://mcp.fitaily.com/mcp";
const PROTOCOL_VERSION = "2025-06-18";

const VERIFY_CLIENT_ID = process.env.FITAILY_VERIFY_CLIENT_ID;
const VERIFY_REDIRECT_URI = process.env.FITAILY_VERIFY_REDIRECT_URI || "https://example.com/fitaily-verify/callback";
const VERIFY_EMAIL = process.env.FITAILY_VERIFY_EMAIL;
const VERIFY_PASSWORD = process.env.FITAILY_VERIFY_PASSWORD;

const PUBLIC_URLS = {
  websiteURL: "https://fitaily.com/mcp",
  supportURL: "https://fitaily.com/contact",
  privacyPolicyURL: "https://fitaily.com/privacy-policy",
  termsOfServiceURL: "https://fitaily.com/terms-of-service",
};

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
    check(
      "OpenAI auth declares authorizationUrl",
      auth?.authorizationUrl === "https://fitaily.com/api/oauth/authorize",
      auth?.authorizationUrl ?? "missing",
    );
    check(
      "OpenAI auth declares tokenUrl",
      auth?.tokenUrl === "https://fitaily.com/api/oauth/token",
      auth?.tokenUrl ?? "missing",
    );
    check(
      "OpenAI auth declares registrationUrl for DCR",
      auth?.registrationUrl === "https://fitaily.com/api/oauth/register",
      auth?.registrationUrl ?? "missing",
    );
    check("OpenAI client uses DCR", auth?.client?.mode === "dcr");
    check("OpenAI auth has no secrets", !/clientSecret|client_secret|apiKey/i.test(JSON.stringify(auth ?? {})));
    check(
      "OpenAI interface links the logo",
      plugin.extensions?.["com.openai"]?.interface?.logo === "./assets/logo.png",
    );
    for (const key of ["websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"]) {
      const value = plugin.extensions?.["com.openai"]?.interface?.[key];
      check(
        `OpenAI interface has ${key}`,
        typeof value === "string" && value.startsWith("https://"),
        value ?? "missing",
      );
    }
  } else {
    check("portable mcp.json has no provider extensions", server?.extensions === undefined);
  }
}

async function verifyPublicUrls() {
  for (const [name, url] of Object.entries(PUBLIC_URLS)) {
    try {
      const response = await fetch(url, {
        redirect: "manual",
        headers: { "user-agent": "fitaily-verify/1.0" },
      });
      check(`${name} is reachable`, response.status >= 200 && response.status < 400, `${response.status} ${url}`);
    } catch (error) {
      check(`${name} is reachable`, false, `${url}: ${error.message}`);
    }
  }
}

function buildAuthorizeUrl(authorizationEndpoint, clientId, redirectUri, verifier, state) {
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const url = new URL(authorizationEndpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", "nutrition:read");
  url.searchParams.set("state", state);
  url.searchParams.set("resource", MCP_URL);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url;
}

function cookieHeader(response) {
  const list = response.headers.getSetCookie?.() ?? [];
  if (list.length > 0) return list.map((cookie) => cookie.split(";")[0]).join("; ");
  const raw = response.headers.get("set-cookie") ?? "";
  return raw
    .split(/,(?=[^;]+=)/)
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

function parseMcpBody(contentType, text) {
  if (!text) return null;
  if ((contentType ?? "").includes("text/event-stream")) {
    const data = text
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    return data.length > 0 ? JSON.parse(data[data.length - 1]) : null;
  }
  return JSON.parse(text);
}

async function mcpRequest(accessToken, payload) {
  const response = await fetch(MCP_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${accessToken}`,
      "mcp-protocol-version": PROTOCOL_VERSION,
    },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  return { status: response.status, body: parseMcpBody(response.headers.get("content-type"), text) };
}

async function resolveClient(registrationEndpoint, redirectUri) {
  if (VERIFY_CLIENT_ID) {
    check("uses the dedicated verify client", true, VERIFY_CLIENT_ID);
    return VERIFY_CLIENT_ID;
  }

  try {
    const registration = await fetch(registrationEndpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "Fitaily verifier",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      }),
    });
    const client = await registration.json().catch(() => ({}));
    check("DCR registration succeeds", registration.status === 201, String(registration.status));
    check(
      "DCR returns a client_id",
      typeof client.client_id === "string" && client.client_id.length > 0,
      client.client_id ?? "missing",
    );
    check("DCR client has no secret", client.client_secret === undefined);
    check(
      "DCR keeps the requested redirect_uri",
      Array.isArray(client.redirect_uris) && client.redirect_uris.includes(redirectUri),
    );
    if (client.client_id) {
      console.log(`note: created OAuth client ${client.client_id}`);
      console.log(`      reuse it with FITAILY_VERIFY_CLIENT_ID=${client.client_id}`);
    }
    return client.client_id;
  } catch (error) {
    check("DCR registration succeeds", false, error.message);
    return undefined;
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
        protocolVersion: PROTOCOL_VERSION,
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

  await verifyPublicUrls();

  if (typeof as.registration_endpoint !== "string") return;
  const clientId = await resolveClient(as.registration_endpoint, VERIFY_REDIRECT_URI);
  if (!clientId) return;

  const verifier = randomBytes(32).toString("base64url");
  const authorizeUrl = buildAuthorizeUrl(as.authorization_endpoint, clientId, VERIFY_REDIRECT_URI, verifier, "smoke");

  // Anonymous browsers get the login page (200) or a redirect to it. Accept
  // both, but reject an OAuth error bounced back to the client.
  const authorize = await fetch(authorizeUrl, { redirect: "manual" });
  const authorizeLocation = authorize.headers.get("location") ?? "";
  const authorizeOk = authorize.status === 200 || authorize.status === 302 || authorize.status === 303;
  check("authorize endpoint responds", authorizeOk, String(authorize.status));
  if (authorize.status === 302 || authorize.status === 303) {
    const target = new URL(authorizeLocation, issuer);
    const oauthError = target.searchParams.get("error");
    check("authorize redirect has no OAuth error", !oauthError, oauthError ?? target.href);
    check(
      "authorize redirects to the client or a login page",
      target.href.startsWith(VERIFY_REDIRECT_URI) || target.origin === new URL(issuer).origin,
      target.href,
    );
  }

  // Token endpoint is alive and rejects an unknown code with invalid_grant.
  const token = await fetch(as.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: "fitaily-verify-invalid-code",
      redirect_uri: VERIFY_REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
      resource: MCP_URL,
    }),
  });
  const tokenBody = await token.json().catch(() => ({}));
  check(
    "token endpoint rejects an unknown code",
    token.status === 400 && tokenBody.error === "invalid_grant",
    `${token.status} ${tokenBody.error ?? ""}`.trim(),
  );

  if (e2e) await verifyEndToEnd(as, clientId);
}

async function verifyEndToEnd(as, clientId) {
  if (!VERIFY_EMAIL || !VERIFY_PASSWORD) {
    check("full OAuth end-to-end", false, "set FITAILY_VERIFY_EMAIL and FITAILY_VERIFY_PASSWORD, or drop --e2e");
    return;
  }

  const verifier = randomBytes(32).toString("base64url");
  const state = `e2e-${randomBytes(8).toString("hex")}`;
  const authorizeUrl = buildAuthorizeUrl(as.authorization_endpoint, clientId, VERIFY_REDIRECT_URI, verifier, state);

  const login = await fetch(authorizeUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "text/html" },
    body: new URLSearchParams({ email: VERIFY_EMAIL, password: VERIFY_PASSWORD }),
    redirect: "manual",
  });
  check("login accepts the test account", login.status === 302 || login.status === 303, String(login.status));

  const cookies = cookieHeader(login);
  check("login sets a session cookie", /(^|;\s*)accessToken=/.test(cookies));
  const continueUrl = new URL(login.headers.get("location") ?? "/", as.authorization_endpoint).toString();
  if (login.status !== 302 && login.status !== 303) return;

  const consent = await fetch(continueUrl, {
    headers: { cookie: cookies, accept: "text/html" },
    redirect: "manual",
  });
  check(
    "consent redirects back to the client",
    consent.status === 302 || consent.status === 303,
    String(consent.status),
  );

  const callback = new URL(consent.headers.get("location") ?? VERIFY_REDIRECT_URI, VERIFY_REDIRECT_URI);
  const code = callback.searchParams.get("code");
  check("callback carries an authorization code", typeof code === "string" && code.length > 0);
  check(
    "callback preserves state",
    callback.searchParams.get("state") === state,
    callback.searchParams.get("state") ?? "missing",
  );
  if (!code) return;

  const token = await fetch(as.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: VERIFY_REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
      resource: MCP_URL,
    }),
  });
  const tokenBody = await token.json().catch(() => ({}));
  const accessToken = tokenBody.access_token;
  check(
    "token exchange returns an access token",
    token.status === 200 && typeof accessToken === "string" && accessToken.length > 0,
    `${token.status} ${tokenBody.error ?? ""}`.trim(),
  );
  if (!accessToken) return;

  const initialized = await mcpRequest(accessToken, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "fitaily-verify", version: "1.0.0" },
    },
  });
  check("authenticated MCP initialize succeeds", initialized.status === 200 && Boolean(initialized.body?.result));

  const tools = await mcpRequest(accessToken, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  const toolCount = tools.body?.result?.tools?.length ?? 0;
  check("tools/list returns the Fitaily catalog", tools.status === 200 && toolCount >= 80, `${toolCount} tools`);

  const profile = await mcpRequest(accessToken, {
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "get_profile", arguments: {} },
  });
  check(
    "protected tool call succeeds",
    profile.status === 200 && Boolean(profile.body?.result) && profile.body.result.isError !== true,
    profile.body?.error?.message ?? "",
  );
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
