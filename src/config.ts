import { readFileSync } from "node:fs";
import type { Icon } from "@modelcontextprotocol/server";

export const SERVER_NAME = "fitaily";
export const SERVER_VERSION: string = (() => {
  try {
    return (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string })
      .version;
  } catch {
    return "0.0.0";
  }
})();
export const SERVER_TITLE = "Fitaily";
export const SERVER_DESCRIPTION = "Log meals, plan nutrition, and review training from your Fitaily account.";
export const SERVER_INSTRUCTIONS =
  "Fitaily gives access to the user’s own nutrition, training, body-progress, analytics, and dashboard data. Start with get_dashboard_summary for an overview or get_today_nutrition for one day. Call get_profile before giving calorie or macro advice. Never invent food IDs, exercise IDs, or catalog macros: use search_foods and search_exercises. An explicit request to add, log or save something (for example “add this to Fitaily”, “log it”, “dodaj”, “zapisz”) is consent: call the write tool without asking for permission again. A passive mention (“I had eggs for breakfast”) is not a save request: propose the entry and write only after the user agrees. When details are missing, ask for all of them in ONE message, never one per message, and offer common defaults. If search_foods has no match, retry with the simpler ingredient name; then call estimate_meal for an AI estimate (it uses the user's AI quota) or fall back to a standard-nutrition estimate clearly labeled as an estimate — a missing catalog entry must not block logging. Edits, deletes and replacements always need explicit confirmation before the tool runs. This is logging and information, not medical advice. Reply in the user’s language.";
export const WEBSITE_URL = "https://fitaily.com/mcp";

/** OAuth scopes advertised by the server and requested by client adapters. */
export const OAUTH_SCOPES = [
  "nutrition:read",
  "training:read",
  "progress:read",
  "nutrition:write",
  "training:write",
  "progress:write",
  "analytics:read",
  "dashboards:read",
  "dashboards:write",
  "agent:read",
  "agent:write",
] as const;
export const SERVER_ICONS: Icon[] = [
  {
    src: "https://fitaily.com/logo/light/Fitaily-512.png",
    mimeType: "image/png",
    sizes: ["512x512"],
    theme: "light",
  },
  {
    src: "https://fitaily.com/logo/dark/Fitaily-512.png",
    mimeType: "image/png",
    sizes: ["512x512"],
    theme: "dark",
  },
];

/** Strip trailing slashes so `${base}${path}` never doubles them. */
function baseUrl(value: string): string {
  return value.replace(/\/+$/, "");
}

export function fitailyApiUrl(): string {
  return baseUrl(process.env.FITAILY_API_URL || "http://localhost:3001/api");
}

/**
 * Public origin used to build absolute media URLs. The API host
 * (`FITAILY_API_URL`) is internal in Docker (`http://backend:3001`), so media
 * must be served from the public web origin instead.
 */
export function fitailyPublicUrl(): string {
  return baseUrl(process.env.FITAILY_PUBLIC_URL || "https://fitaily.com");
}

export function mcpResourceUrl(): string {
  return baseUrl(process.env.MCP_RESOURCE_URL || "https://mcp.fitaily.com/mcp");
}

export function oauthIssuer(): string {
  return baseUrl(process.env.OAUTH_ISSUER || "https://fitaily.com");
}

/**
 * OpenAI Apps domain-verification token served at
 * `/.well-known/openai-apps-challenge` (origin root, HTTPS).
 * Override with `OPENAI_APPS_CHALLENGE_TOKEN` when rotating.
 */
export function openaiAppsChallengeToken(): string {
  return process.env.OPENAI_APPS_CHALLENGE_TOKEN || "nlUdRRxCRUEghNAQZnZbs3aJKkrMgqw0kxr8IYW_Ws8";
}

export function port(): number {
  return Number(process.env.PORT || 3091);
}

/** `*` (default) or a comma-separated allowlist of origins. */
export function corsOrigin(): string | string[] {
  const raw = (process.env.CORS_ORIGIN || "*").trim();
  if (raw === "*") return "*";
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/**
 * Number of reverse proxies to trust (default 1: one proxy/tunnel hop).
 * Needed for the client IP in rate limiting and for the https scheme in
 * `req.protocol`. Set `TRUST_PROXY=false` when the process is directly exposed.
 */
export function trustProxy(): number | boolean {
  const raw = process.env.TRUST_PROXY;
  if (raw === undefined || raw === "") return 1;
  if (raw === "true") return true;
  if (raw === "false") return false;
  const hops = Number(raw);
  return Number.isFinite(hops) ? hops : 1;
}

export function bodyLimit(): string {
  return process.env.MCP_BODY_LIMIT || "1mb";
}

export function rateLimitWindowMs(): number {
  return Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000);
}

export function rateLimitMax(): number {
  return Number(process.env.RATE_LIMIT_MAX || 10_000);
}

export function userRateLimitMax(): number {
  return Number(process.env.MCP_USER_RATE_LIMIT_MAX || 300);
}

export function accessLogEnabled(): boolean {
  return process.env.ACCESS_LOG !== "false";
}
