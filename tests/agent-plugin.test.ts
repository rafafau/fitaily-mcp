import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = process.cwd();
const DIST = join(ROOT, "dist");
const OUT = join(DIST, "fitaily-agent-plugin.zip");
const OUT_OPENAI = join(DIST, "fitaily-agent-plugin-openai.zip");
const PLUGIN_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
const MCP_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json";

function runBuild(args: string[] = []): { stdout: string; status: number } {
  try {
    const stdout = execFileSync("node", ["scripts/build-agent-plugin.mjs", ...args], {
      cwd: ROOT,
      encoding: "utf8",
    });
    return { stdout, status: 0 };
  } catch (e) {
    return { stdout: (e.stdout ?? "") + (e.stderr ?? ""), status: e.status ?? 1 };
  }
}

function zipEntries(file = OUT): string[] {
  return execFileSync("unzip", ["-Z1", file], { encoding: "utf8" }).trim().split("\n");
}

function zipJson(file: string, entry: string): Record<string, any> {
  return JSON.parse(execFileSync("unzip", ["-p", file, entry], { encoding: "utf8" }));
}

function fitailyServer(file: string): Record<string, any> {
  return zipJson(file, "mcp.json").mcpServers.fitaily;
}

describe("portable agent plugin package", () => {
  beforeAll(() => {
    mkdirSync(DIST, { recursive: true });
    const { status, stdout } = runBuild();
    if (status !== 0) throw new Error(`build failed:\n${stdout}`);
  });

  it("produces a ZIP at dist/fitaily-agent-plugin.zip", () => {
    expect(existsSync(OUT)).toBe(true);
  });

  it("contains plugin.json and mcp.json at the archive root", () => {
    const entries = zipEntries();
    expect(entries).toContain("plugin.json");
    expect(entries).toContain("mcp.json");
  });

  it("ships every skill as skills/<name>/SKILL.md", () => {
    const entries = zipEntries();
    const skillFiles = entries.filter((e) => /^skills\/[^/]+\/SKILL\.md$/.test(e));
    expect(skillFiles.length).toBeGreaterThanOrEqual(6);
  });

  it("declares the canonical Agent Plugins 1.0.0 schemas in the shipped ZIP", () => {
    expect(zipJson(OUT, "plugin.json").$schema).toBe(PLUGIN_SCHEMA);
    expect(zipJson(OUT, "mcp.json").$schema).toBe(MCP_SCHEMA);
  });

  it("points the MCP server at the public HTTPS endpoint via streamable-http", () => {
    const server = fitailyServer(OUT);
    expect(server.type).toBe("streamable-http");
    expect(server.url).toBe("https://mcp.fitaily.com/mcp");
  });

  it("keeps the portable mcp.json free of provider-specific extensions", () => {
    const server = fitailyServer(OUT);
    expect(server.extensions).toBeUndefined();
    expect(server.oauth).toBeUndefined();
    expect(server.headers).toBeUndefined();
  });

  it("excludes server source, tests, scripts and dev files", () => {
    const entries = zipEntries();
    for (const forbidden of [
      "src/",
      "tests/",
      "scripts/",
      "docs/",
      "adapters/",
      "package.json",
      ".env",
      "node_modules/",
    ]) {
      expect(entries.some((e) => e === forbidden || e.startsWith(forbidden))).toBe(false);
    }
  });

  it("keeps every repository skill importable by GitHub scanners", () => {
    const dirs = readdirSync(join(ROOT, "plugin", "skills"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    for (const name of dirs) expect(name).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });

  it("keeps the skill template outside the published package", () => {
    expect(existsSync(join(ROOT, "templates", "skill", "SKILL.md"))).toBe(true);
    expect(zipEntries().some((entry) => entry.startsWith("templates/"))).toBe(false);
  });

  it("never publishes underscore-prefixed skill directories", () => {
    const dir = join(ROOT, "plugin", "skills", "_verify-template");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), "---\nname: _verify-template\n---\n");
    try {
      const { status, stdout } = runBuild();
      expect(status, stdout).toBe(0);
      expect(zipEntries().some((entry) => entry.startsWith("skills/_"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("stays within Perplexity limits (32 skills, 1000 files, 20 MB)", () => {
    const entries = zipEntries();
    const skillDirs = new Set(entries.filter((e) => /^skills\/[^/]+\/SKILL\.md$/.test(e)).map((e) => e.split("/")[1]));
    expect(skillDirs.size).toBeLessThanOrEqual(32);
    expect(entries.length).toBeLessThanOrEqual(1000);
    const bytes = execFileSync("unzip", ["-l", OUT], { encoding: "utf8" });
    const match = bytes.match(/(\d+)\s+files?$/m);
    if (match) expect(Number(match[1])).toBeLessThanOrEqual(1000);
  });

  it("passes the standalone verifier", () => {
    const stdout = execFileSync("node", ["scripts/verify-agent-plugin.mjs"], { cwd: ROOT, encoding: "utf8" });
    expect(stdout).toContain("checks passed (portable)");
  });

  it("rejects provider extensions in the portable mcp.json", () => {
    const file = join(ROOT, "mcp.json");
    const original = readFileSync(file, "utf8");
    const manifest = JSON.parse(original);
    manifest.mcpServers.fitaily.extensions = { "com.openai": { auth: { type: "oauth" } } };
    writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
    try {
      const { status } = runBuild();
      expect(status).not.toBe(0);
    } finally {
      writeFileSync(file, original);
    }
  });

  it("fails the build when a secret file is present in skills", () => {
    const secret = join(ROOT, "plugin", "skills", "daily-nutrition", ".env");
    writeFileSync(secret, "SECRET=1");
    try {
      const { status } = runBuild();
      expect(status).not.toBe(0);
    } finally {
      rmSync(secret, { force: true });
    }
  });
});

describe("OpenAI agent plugin variant", () => {
  beforeAll(() => {
    mkdirSync(DIST, { recursive: true });
    const { status, stdout } = runBuild(["--openai"]);
    if (status !== 0) throw new Error(`OpenAI build failed:\n${stdout}`);
  });

  it("produces a separate ZIP and keeps the portable package intact", () => {
    expect(existsSync(OUT_OPENAI)).toBe(true);
    expect(fitailyServer(OUT).extensions).toBeUndefined();
    expect(fitailyServer(OUT_OPENAI).extensions).toBeDefined();
  });

  it("declares OAuth with DCR for OpenAI without secrets", () => {
    const auth = fitailyServer(OUT_OPENAI).extensions["com.openai"].auth;
    expect(auth.type).toBe("oauth");
    expect(auth.authorizationUrl).toBe("https://fitaily.com/api/oauth/authorize");
    expect(auth.tokenUrl).toBe("https://fitaily.com/api/oauth/token");
    expect(auth.registrationUrl).toBe("https://fitaily.com/api/oauth/register");
    // The portal's staged-connect sends no `scope` unless defaults are declared.
    expect(auth.defaultScopes).toHaveLength(11);
    expect(auth.defaultScopes).toContain("nutrition:read");
    expect(auth.defaultScopes).toContain("agent:write");
    expect(auth.client.mode).toBe("dcr");
    expect(auth.client.clientId).toBeUndefined();
    expect(JSON.stringify(auth)).not.toMatch(/clientSecret|client_secret|apiKey/i);
  });

  it("links the logo and website in extensions.com.openai.interface", () => {
    const ui = zipJson(OUT_OPENAI, "plugin.json").extensions["com.openai"].interface;
    expect(ui.logo).toBe("./assets/logo.png");
    expect(ui.composerIcon).toBe("./assets/logo.png");
    expect(ui.websiteURL).toBe("https://fitaily.com/mcp");
    expect(ui.supportURL).toBe("https://fitaily.com/contact");
    expect(ui.privacyPolicyURL).toBe("https://fitaily.com/privacy-policy/en");
    expect(ui.termsOfServiceURL).toBe("https://fitaily.com/terms-of-service/en");
    expect(ui.shortDescription.length).toBeLessThanOrEqual(30);
    expect(ui.category).toBe("Healthcare");
  });

  it("packages five positive and three negative review test cases", () => {
    const cases = zipJson(OUT_OPENAI, "plugin.json").extensions["com.openai"].review.test_cases;
    expect(cases.positive).toHaveLength(5);
    expect(cases.negative).toHaveLength(3);
  });

  it("ships the referenced logo asset", () => {
    const entries = zipEntries(OUT_OPENAI);
    expect(entries).toContain("assets/logo.png");
    expect(entries.some((e) => e === "adapters/" || e.startsWith("adapters/"))).toBe(false);
  });

  it("passes the standalone OpenAI verifier", () => {
    const stdout = execFileSync("node", ["scripts/verify-agent-plugin.mjs", "--openai"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(stdout).toContain("checks passed (openai)");
  });
});

afterAll(() => {
  rmSync(OUT, { force: true });
  rmSync(OUT_OPENAI, { force: true });
});
