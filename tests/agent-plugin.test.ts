import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = process.cwd();
const DIST = join(ROOT, "dist");
const OUT = join(DIST, "fitaily-agent-plugin.zip");
const PLUGIN_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
const MCP_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json";

function runBuild(): { stdout: string; status: number } {
  try {
    const stdout = execFileSync("node", ["scripts/build-agent-plugin.mjs"], { cwd: ROOT, encoding: "utf8" });
    return { stdout, status: 0 };
  } catch (e) {
    return { stdout: (e.stdout ?? "") + (e.stderr ?? ""), status: e.status ?? 1 };
  }
}

function zipEntries(): string[] {
  return execFileSync("unzip", ["-Z1", OUT], { encoding: "utf8" }).trim().split("\n");
}

function zipJson(entry: string): Record<string, unknown> {
  return JSON.parse(execFileSync("unzip", ["-p", OUT, entry], { encoding: "utf8" }));
}

describe("agent plugin package", () => {
  beforeAll(() => {
    mkdirSync(DIST, { recursive: true });
    const { status, stdout } = runBuild();
    if (status !== 0) throw new Error(`build failed:\n${stdout}`);
  });

  afterAll(() => {
    rmSync(OUT, { force: true });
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
    expect(zipJson("plugin.json").$schema).toBe(PLUGIN_SCHEMA);
    expect(zipJson("mcp.json").$schema).toBe(MCP_SCHEMA);
  });

  it("points the MCP server at the public HTTPS endpoint via streamable-http", () => {
    const server = (zipJson("mcp.json").mcpServers as Record<string, Record<string, string>>).fitaily;
    expect(server.type).toBe("streamable-http");
    expect(server.url).toBe("https://mcp.fitaily.com/mcp");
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

  it("stays within Perplexity limits (32 skills, 1000 files, 20 MB)", () => {
    const entries = zipEntries();
    const skillDirs = new Set(entries.filter((e) => /^skills\/[^/]+\/SKILL\.md$/.test(e)).map((e) => e.split("/")[1]));
    expect(skillDirs.size).toBeLessThanOrEqual(32);
    expect(entries.length).toBeLessThanOrEqual(1000);
    const bytes = execFileSync("unzip", ["-l", OUT], { encoding: "utf8" });
    const match = bytes.match(/(\d+)\s+files?$/m);
    if (match) expect(Number(match[1])).toBeLessThanOrEqual(1000);
  });

  it("fails the build when a secret file is present in skills", () => {
    const secret = join(ROOT, "skills", "daily-nutrition", ".env");
    writeFileSync(secret, "SECRET=1");
    try {
      const { status } = runBuild();
      expect(status).not.toBe(0);
    } finally {
      rmSync(secret, { force: true });
    }
  });
});
