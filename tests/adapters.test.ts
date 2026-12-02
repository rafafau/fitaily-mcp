import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { OAUTH_SCOPES } from "../src/config.js";

const ROOT = process.cwd();
const ADAPTERS = join(ROOT, "adapters");
const MCP_URL = "https://mcp.fitaily.com/mcp";
const allowedScopes = new Set<string>(OAUTH_SCOPES);

type Json = Record<string, any>;

function readAdapter(rel: string): Json {
  return JSON.parse(readFileSync(join(ADAPTERS, rel), "utf8")) as Json;
}

function jsonFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => join(entry.parentPath, entry.name));
}

function fitailyServer(file: Json): Json {
  return file.mcpServers.fitaily;
}

describe("client adapters", () => {
  it("keeps every adapter JSON valid", () => {
    const files = jsonFiles(ADAPTERS);
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const file of files) {
      expect(() => JSON.parse(readFileSync(file, "utf8")), relative(ROOT, file)).not.toThrow();
    }
  });

  it("configures Gemini CLI with httpUrl and OAuth, not url/SSE", () => {
    const server = fitailyServer(readAdapter("gemini/settings.read.json"));
    expect(server.httpUrl).toBe(MCP_URL);
    expect(server.url).toBeUndefined();
    expect(server.oauth.enabled).toBe(true);
    expect(server.oauth.clientId).toBeUndefined();
    expect(server.oauth.clientSecret).toBeUndefined();
  });

  it("requests only known scopes, read-only by default", () => {
    const read = fitailyServer(readAdapter("gemini/settings.read.json")).oauth.scopes as string[];
    const write = fitailyServer(readAdapter("gemini/settings.read-write.json")).oauth.scopes as string[];
    for (const scope of [...read, ...write]) expect(allowedScopes.has(scope), scope).toBe(true);
    expect(read.some((scope) => scope.endsWith(":write"))).toBe(false);
    expect(write).toEqual(expect.arrayContaining(["nutrition:write", "training:write"]));
  });

  it("configures Claude Code with the http transport alias", () => {
    const server = fitailyServer(readAdapter("claude/claude-code.mcp.json"));
    expect(server.type).toBe("http");
    expect(server.url).toBe(MCP_URL);
    expect(server.headers).toBeUndefined();
  });

  it("keeps OpenAI presentation in the plugin manifest and free of auth secrets", () => {
    const extension = readAdapter("openai/plugin.extension.json");
    const openai = extension.extensions["com.openai"];
    expect(openai.auth).toBeUndefined();
    expect(openai.interface.websiteURL).toBe("https://fitaily.com/mcp");
    expect(openai.interface.supportURL).toBe("https://fitaily.com/contact");
    expect(openai.interface.privacyPolicyURL).toBe("https://fitaily.com/privacy-policy/en");
    expect(openai.interface.termsOfServiceURL).toBe("https://fitaily.com/terms-of-service/en");
    expect(openai.interface.logo).toBe("./assets/logo.png");
    expect(openai.interface.shortDescription.length).toBeLessThanOrEqual(30);
    expect(openai.interface.category).toBe("Healthcare");
    expect(JSON.stringify(extension)).not.toMatch(/clientSecret|client_secret|apiKey/i);
  });

  it("ships five positive and three negative OpenAI review test cases", () => {
    const openai = readAdapter("openai/plugin.extension.json").extensions["com.openai"];
    const cases = openai.review.test_cases;
    expect(cases.positive).toHaveLength(5);
    expect(cases.negative).toHaveLength(3);
    for (const testCase of cases.positive) {
      expect(testCase.description).toBeTruthy();
      expect(testCase.prompt).toBeTruthy();
      expect(testCase.tools_triggered).toBeTruthy();
      expect(testCase.expected_behavior).toBeTruthy();
    }
    for (const testCase of cases.negative) {
      expect(testCase.description).toBeTruthy();
      expect(testCase.prompt).toBeTruthy();
    }
  });

  it("declares OpenAI OAuth with DCR only in the OpenAI mcp variant", () => {
    const mcp = readAdapter("openai/mcp.openai.json");
    const auth = fitailyServer(mcp).extensions["com.openai"].auth;
    expect(auth.type).toBe("oauth");
    expect(auth.client.mode).toBe("dcr");
    expect(auth.client.clientId).toBeUndefined();
    expect(JSON.stringify(mcp)).not.toMatch(/clientSecret|client_secret|apiKey/i);
  });

  it("keeps the portable mcp.json free of provider-specific fields", () => {
    const mcp = JSON.parse(readFileSync(join(ROOT, "mcp.json"), "utf8")) as Json;
    const server = fitailyServer(mcp);
    expect(mcp.$schema).toBe("https://agent-plugins.org/schemas/1.0.0/mcp.schema.json");
    expect(server.type).toBe("streamable-http");
    expect(server.url).toBe(MCP_URL);
    expect(server.extensions).toBeUndefined();
    expect(server.oauth).toBeUndefined();
    expect(server.headers).toBeUndefined();
  });
});
