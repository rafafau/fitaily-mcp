#!/usr/bin/env node
/**
 * Builds dist/fitaily-agent-plugin.zip — a portable Agent Plugins 1.0.0 package
 * for Perplexity and other conformant clients.
 *
 * The ZIP contains only distribution files:
 *   plugin.json, mcp.json, skills/<name>/SKILL.md, assets/
 * It never contains server source, tests, .env, tokens or dev files.
 *
 * Validation (fails the build on any error):
 *  - plugin.json and mcp.json match the Agent Plugins 1.0.0 schemas
 *    (https://agent-plugins.org/schemas/1.0.0/*.schema.json);
 *  - skills pass `pnpm validate:skills` (run separately in CI);
 *  - Perplexity limits: <= 32 skills, <= 1000 files, <= 20 MB unpacked;
 *  - no secret or developer files in the archive.
 *
 * Run with `pnpm build:agent-plugin`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const OUT = join(DIST, "fitaily-agent-plugin.zip");
const STAGING = join(DIST, ".agent-plugin-stage");

const LIMITS = { skills: 32, files: 1000, bytes: 20 * 1024 * 1024 };
const PLUGIN_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
const MCP_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json";

const errors = [];
const fail = (msg) => errors.push(msg);

// --- manifest validation (Agent Plugins 1.0.0) -----------------------------

function validatePluginManifest() {
  const file = join(ROOT, "plugin.json");
  if (!existsSync(file)) return fail("plugin.json is missing");
  let m;
  try {
    m = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    return fail(`plugin.json is not valid JSON: ${e.message}`);
  }
  if (m.$schema !== PLUGIN_SCHEMA) fail(`plugin.json $schema must be "${PLUGIN_SCHEMA}"`);
  if (typeof m.name !== "string" || m.name.length < 1 || m.name.length > 64) {
    fail("plugin.json name must be 1-64 characters");
  } else if (!/^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(m.name)) {
    fail(
      "plugin.json name must be lowercase ASCII letters, digits, hyphens or periods, begin/end alphanumeric, no '--' or '..'",
    );
  }
  const allowed = new Set([
    "$schema",
    "name",
    "version",
    "description",
    "author",
    "homepage",
    "repository",
    "license",
    "keywords",
    "extensions",
  ]);
  for (const key of Object.keys(m)) if (!allowed.has(key)) fail(`plugin.json has unknown field "${key}"`);
  if (m.author !== undefined) {
    if (typeof m.author !== "object" || m.author === null) fail("plugin.json author must be an object");
    else
      for (const k of Object.keys(m.author))
        if (!["name", "email", "url"].includes(k)) fail(`plugin.json author has unknown field "${k}"`);
  }
  if (m.keywords !== undefined && (!Array.isArray(m.keywords) || m.keywords.some((k) => typeof k !== "string"))) {
    fail("plugin.json keywords must be an array of strings");
  }
  if (m.description !== undefined && m.description.length > 1024)
    fail("plugin.json description is longer than 1024 characters");
}

function validateMcpManifest() {
  const file = join(ROOT, "mcp.json");
  if (!existsSync(file)) return fail("mcp.json is missing");
  let m;
  try {
    m = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    return fail(`mcp.json is not valid JSON: ${e.message}`);
  }
  if (m.$schema !== MCP_SCHEMA) fail(`mcp.json $schema must be "${MCP_SCHEMA}"`);
  if (typeof m.mcpServers !== "object" || m.mcpServers === null || Array.isArray(m.mcpServers)) {
    return fail("mcp.json mcpServers must be an object");
  }
  const allowedServerKeys = {
    "streamable-http": ["type", "url", "headers"],
    sse: ["type", "url", "headers"],
    stdio: ["type", "command", "args", "env", "cwd"],
  };
  for (const [name, server] of Object.entries(m.mcpServers)) {
    if (typeof server !== "object" || server === null) return fail(`mcp.json server "${name}" must be an object`);
    const type = server.type;
    if (!allowedServerKeys[type]) return fail(`mcp.json server "${name}" has unsupported type "${type}"`);
    for (const key of Object.keys(server))
      if (!allowedServerKeys[type].includes(key))
        fail(`mcp.json server "${name}" has unknown field "${key}" for type ${type}`);
    if (type === "streamable-http" || type === "sse") {
      if (typeof server.url !== "string" || server.url.length < 1) fail(`mcp.json server "${name}" url is required`);
      else if (!/^https:\/\//.test(server.url)) fail(`mcp.json server "${name}" url must use HTTPS`);
    }
    if (type === "stdio" && (typeof server.command !== "string" || server.command.length < 1))
      fail(`mcp.json server "${name}" command is required`);
    if (
      server.headers !== undefined &&
      (typeof server.headers !== "object" ||
        server.headers === null ||
        Object.values(server.headers).some((v) => typeof v !== "string"))
    ) {
      fail(`mcp.json server "${name}" headers must be an object of strings`);
    }
  }
  for (const key of Object.keys(m))
    if (!["$schema", "mcpServers"].includes(key)) fail(`mcp.json has unknown field "${key}"`);
}

// --- package assembly ------------------------------------------------------

const SECRET_PATTERNS = [
  /\.env(\.|$)/i,
  /(^|\/)\.git(\/|$)/,
  /(^|\/)\.DS_Store$/,
  /\.pem$/i,
  /\.key$/i,
  /(^|\/)id_rsa/,
  /\.log$/i,
  /\.tsbuildinfo$/,
];
const DEV_DIRS = new Set(["src", "tests", "scripts", "docs", "node_modules", "dist", ".git", ".husky", "adapters"]);
const isSecretOrDev = (rel) => SECRET_PATTERNS.some((re) => re.test(rel)) || DEV_DIRS.has(rel.split("/")[0]);

function collectSkills() {
  const skillsDir = join(ROOT, "skills");
  const dirs = readdirSync(skillsDir).filter((e) => !e.startsWith("_") && statSync(join(skillsDir, e)).isDirectory());
  if (dirs.length === 0) fail("skills/: no skills found");
  if (dirs.length > LIMITS.skills) fail(`skills/: ${dirs.length} skills exceeds Perplexity limit of ${LIMITS.skills}`);
  return dirs;
}

function scanForSecrets(skillDirs) {
  for (const dir of skillDirs) {
    const src = join(ROOT, "skills", dir);
    for (const entry of readdirSync(src)) {
      const rel = `skills/${dir}/${entry}`;
      if (isSecretOrDev(rel)) fail(`skills contain forbidden path: ${rel}`);
    }
  }
  for (const entry of existsSync(join(ROOT, "assets")) ? readdirSync(join(ROOT, "assets")) : []) {
    const rel = `assets/${entry}`;
    if (isSecretOrDev(rel)) fail(`assets contain forbidden path: ${rel}`);
  }
}

function stagePackage(skillDirs) {
  rmSync(STAGING, { recursive: true, force: true });
  mkdirSync(STAGING, { recursive: true });
  writeFileSync(join(STAGING, "plugin.json"), readFileSync(join(ROOT, "plugin.json")));
  writeFileSync(join(STAGING, "mcp.json"), readFileSync(join(ROOT, "mcp.json")));
  for (const dir of skillDirs) {
    const src = join(ROOT, "skills", dir);
    const dst = join(STAGING, "skills", dir);
    mkdirSync(dst, { recursive: true });
    for (const entry of readdirSync(src)) {
      if (entry.startsWith(".")) continue;
      writeFileSync(join(dst, entry), readFileSync(join(src, entry)));
    }
  }
  const assets = join(ROOT, "assets");
  if (existsSync(assets)) {
    for (const entry of readdirSync(assets)) {
      if (entry.startsWith(".")) continue;
      const dst = join(STAGING, "assets", entry);
      mkdirSync(dirname(dst), { recursive: true });
      writeFileSync(dst, readFileSync(join(assets, entry)));
    }
  }
}

function walk(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const rel = full.slice(base.length + 1);
    if (isSecretOrDev(rel)) continue;
    if (statSync(full).isDirectory()) out.push(...walk(full, base));
    else out.push({ full, rel });
  }
  return out;
}

function checkLimitsAndSecrets(files) {
  if (files.length > LIMITS.files)
    fail(`package has ${files.length} files, exceeds Perplexity limit of ${LIMITS.files}`);
  let total = 0;
  for (const { full, rel } of files) {
    total += statSync(full).size;
    if (isSecretOrDev(rel)) fail(`package contains forbidden path: ${rel}`);
  }
  if (total > LIMITS.bytes)
    fail(`package is ${(total / 1024 / 1024).toFixed(1)} MB, exceeds Perplexity limit of 20 MB`);
  return total;
}

function zip(srcDir, outFile) {
  rmSync(outFile, { force: true });
  // -X: no extra attributes, -r: recursive, -q: quiet
  execFileSync("zip", ["-X", "-r", "-q", outFile, "."], { cwd: srcDir });
}

// --- main ------------------------------------------------------------------

validatePluginManifest();
validateMcpManifest();
if (errors.length > 0) {
  for (const e of errors) console.error(`error ${e}`);
  process.exit(1);
}

const skillDirs = collectSkills();
scanForSecrets(skillDirs);
if (errors.length > 0) {
  for (const e of errors) console.error(`error ${e}`);
  process.exit(1);
}
stagePackage(skillDirs);
const files = walk(STAGING);
const bytes = checkLimitsAndSecrets(files);
if (errors.length > 0) {
  for (const e of errors) console.error(`error ${e}`);
  rmSync(STAGING, { recursive: true, force: true });
  process.exit(1);
}

mkdirSync(DIST, { recursive: true });
zip(STAGING, OUT);
rmSync(STAGING, { recursive: true, force: true });

console.log(`ok  ${OUT}`);
console.log(`    ${skillDirs.length} skills, ${files.length} files, ${(bytes / 1024).toFixed(1)} KB unpacked`);
