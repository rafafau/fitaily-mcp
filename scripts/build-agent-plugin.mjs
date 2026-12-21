#!/usr/bin/env node
/**
 * Builds Agent Plugins ZIPs.
 *
 *   pnpm build:agent-plugin          -> dist/fitaily-agent-plugin.zip
 *   pnpm build:agent-plugin:openai   -> dist/fitaily-agent-plugin-openai.zip
 *
 * Sources in the repo:
 *   plugin/ (the Claude plugin: .claude-plugin/plugin.json, .claude-plugin/icon.png, skills/), mcp.json
 *
 * The portable ZIP contains only distribution files:
 *   plugin.json, mcp.json, skills/<name>/SKILL.md, assets/logo.png (the icon)
 * It never contains server source, tests, .env, tokens, adapters or dev files.
 *
 * The OpenAI variant is the same package with two intentional overlays:
 *  - plugin.json gets extensions.com.openai.interface (logo, website, privacy);
 *  - mcp.json gets extensions["com.openai"].auth (OAuth + DCR).
 *
 * OpenAI's `extensions` field is not part of the portable Agent Plugins MCP
 * schema (`additionalProperties: false`), so it must never leak into the
 * portable ZIP used by Perplexity and other conformant clients.
 *
 * Validation (fails the build on any error):
 *  - portable plugin.json/mcp.json match the Agent Plugins 1.0.0 schemas;
 *  - the OpenAI variant validates the com.openai auth overlay instead;
 *  - Perplexity limits: <= 32 skills, <= 1000 files, <= 20 MB unpacked;
 *  - no secret or developer files in the archive.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const VARIANT = process.argv.includes("--openai") ? "openai" : "portable";
const OUT = join(DIST, VARIANT === "openai" ? "fitaily-agent-plugin-openai.zip" : "fitaily-agent-plugin.zip");
const STAGING = join(DIST, `.agent-plugin-stage-${VARIANT}`);

const OPENAI_MCP = join(ROOT, "adapters", "openai", "mcp.openai.json");
const OPENAI_PLUGIN_EXTENSION = join(ROOT, "adapters", "openai", "plugin.extension.json");

// The manifest and icon live where Claude plugin loaders expect them. The ZIP keeps the
// portable layout (plugin.json at the root, icon at assets/logo.png) that the OpenAI
// extension and other Agent Plugins clients point at.
const PLUGIN_DIR = join(ROOT, "plugin");
const PLUGIN_MANIFEST = join(PLUGIN_DIR, ".claude-plugin", "plugin.json");
const ICON_SRC = join(PLUGIN_DIR, ".claude-plugin", "icon.png");
const ICON_ZIP_PATH = "assets/logo.png";

const LIMITS = { skills: 32, files: 1000, bytes: 20 * 1024 * 1024 };
const PLUGIN_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";
const MCP_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json";

const errors = [];
const fail = (msg) => errors.push(msg);

// --- helpers ---------------------------------------------------------------

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isHttps = (value) => typeof value === "string" && /^https:\/\//.test(value);
const isStringArray = (value) =>
  Array.isArray(value) && value.every((item) => typeof item === "string" && item.trim().length > 0);

function readJson(file, label) {
  if (!existsSync(file)) {
    fail(`${label} is missing`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    fail(`${label} is not valid JSON: ${e.message}`);
    return null;
  }
}

function exitOnErrors() {
  if (errors.length === 0) return;
  for (const error of errors) console.error(`error ${error}`);
  rmSync(STAGING, { recursive: true, force: true });
  process.exit(1);
}

// --- manifest validation (Agent Plugins 1.0.0) -----------------------------

function validatePluginManifest(m) {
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
    if (!isObject(m.author)) fail("plugin.json author must be an object");
    else
      for (const key of Object.keys(m.author))
        if (!["name", "email", "url"].includes(key)) fail(`plugin.json author has unknown field "${key}"`);
  }
  if (m.keywords !== undefined && !isStringArray(m.keywords)) fail("plugin.json keywords must be an array of strings");
  if (m.description !== undefined && m.description.length > 1024)
    fail("plugin.json description is longer than 1024 characters");
  if (m.extensions !== undefined) {
    if (!isObject(m.extensions)) fail("plugin.json extensions must be an object");
    else
      for (const [namespace, value] of Object.entries(m.extensions))
        if (!isObject(value)) fail(`plugin.json extension "${namespace}" must be an object`);
  }
  if (VARIANT === "openai") validateOpenAIPluginExtension(m);
}

const OPENAI_CATEGORIES = new Set([
  "Productivity",
  "Creativity",
  "Developer Tools",
  "Business & Operations",
  "Data & Analytics",
  "Communication",
  "Education & Research",
  "Security",
  "Finance",
  "Healthcare",
  "Travel",
  "Entertainment",
  "Other",
]);

function validateOpenAIPluginExtension(m) {
  const openai = m.extensions?.["com.openai"];
  if (!isObject(openai)) {
    fail('OpenAI variant requires plugin.json extensions["com.openai"]');
    return;
  }
  const ui = openai.interface;
  if (!isObject(ui)) {
    fail('OpenAI variant requires extensions["com.openai"].interface');
    return;
  }
  for (const key of ["logo", "composerIcon"]) {
    const value = ui[key];
    if (value === undefined) continue;
    if (typeof value !== "string" || !value.startsWith("./assets/")) {
      fail(`extensions["com.openai"].interface.${key} must be a ./assets/ path`);
      continue;
    }
    if (value !== `./${ICON_ZIP_PATH}`)
      fail(
        `extensions["com.openai"].interface.${key} must be ./${ICON_ZIP_PATH} (packaged from plugin/.claude-plugin/icon.png)`,
      );
    else if (!existsSync(ICON_SRC))
      fail(`extensions["com.openai"].interface.${key} needs plugin/.claude-plugin/icon.png`);
  }
  if (ui.logo === undefined) fail('OpenAI variant requires extensions["com.openai"].interface.logo');
  for (const key of ["websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"]) {
    if (ui[key] === undefined) fail(`OpenAI variant requires extensions["com.openai"].interface.${key}`);
    else if (!isHttps(ui[key])) fail(`extensions["com.openai"].interface.${key} must use HTTPS`);
  }
  if (ui.capabilities !== undefined && !isStringArray(ui.capabilities))
    fail('extensions["com.openai"].interface.capabilities must be an array of strings');
  if (typeof ui.shortDescription !== "string" || ui.shortDescription.trim().length === 0)
    fail('OpenAI variant requires extensions["com.openai"].interface.shortDescription');
  else if (ui.shortDescription.length > 30)
    fail(`extensions["com.openai"].interface.shortDescription is ${ui.shortDescription.length} chars, max 30`);
  if (ui.category === undefined) fail('OpenAI variant requires extensions["com.openai"].interface.category');
  else if (!OPENAI_CATEGORIES.has(ui.category))
    fail(`extensions["com.openai"].interface.category "${ui.category}" is not a supported category`);
  validateOpenAIReview(openai.review);
}

const REVIEW_CASE_KEYS = new Set([
  "description",
  "prompt",
  "tools_triggered",
  "expected_behavior",
  "file_attachment_urls",
  "expected_output_url",
]);

function validateReviewCase(testCase, label, { requireOutcome }) {
  if (!isObject(testCase)) return fail(`${label} must be an object`);
  for (const key of Object.keys(testCase)) if (!REVIEW_CASE_KEYS.has(key)) fail(`${label} has unknown field "${key}"`);
  for (const key of ["description", "prompt"]) {
    if (typeof testCase[key] !== "string" || testCase[key].trim().length === 0) fail(`${label}.${key} is required`);
  }
  if (testCase.description !== undefined && testCase.description.length > 4000)
    fail(`${label}.description is longer than 4000 characters`);
  if (requireOutcome) {
    for (const key of ["tools_triggered", "expected_behavior"]) {
      if (typeof testCase[key] !== "string" || testCase[key].trim().length === 0)
        fail(`${label}.${key} is required for positive cases`);
    }
  }
  if (testCase.file_attachment_urls !== undefined && !isStringArray(testCase.file_attachment_urls))
    fail(`${label}.file_attachment_urls must be an array of strings`);
  if (testCase.expected_output_url !== undefined && !isHttps(testCase.expected_output_url))
    fail(`${label}.expected_output_url must use HTTPS`);
}

function validateOpenAIReview(review) {
  if (review === undefined) return;
  if (!isObject(review)) return fail('extensions["com.openai"].review must be an object');
  for (const key of Object.keys(review))
    if (!["test_cases", "demo_recording_url", "commerce", "commerce_description"].includes(key))
      fail(`extensions["com.openai"].review has unknown field "${key}"`);
  if (review.demo_recording_url !== undefined && !isHttps(review.demo_recording_url))
    fail('extensions["com.openai"].review.demo_recording_url must use HTTPS');
  const cases = review.test_cases;
  if (cases === undefined) return;
  if (!isObject(cases)) return fail('extensions["com.openai"].review.test_cases must be an object');
  for (const key of Object.keys(cases))
    if (!["positive", "negative"].includes(key)) fail(`review.test_cases has unknown field "${key}"`);
  const positive = cases.positive ?? [];
  const negative = cases.negative ?? [];
  if (!Array.isArray(positive) || !Array.isArray(negative))
    return fail("review.test_cases.positive and .negative must be arrays");
  positive.forEach((testCase, i) =>
    validateReviewCase(testCase, `review.test_cases.positive[${i}]`, { requireOutcome: true }),
  );
  negative.forEach((testCase, i) =>
    validateReviewCase(testCase, `review.test_cases.negative[${i}]`, { requireOutcome: false }),
  );
  if (VARIANT === "openai") {
    if (positive.length !== 5)
      fail(`review.test_cases.positive must have exactly 5 cases for OpenAI review (has ${positive.length})`);
    if (negative.length !== 3)
      fail(`review.test_cases.negative must have exactly 3 cases for OpenAI review (has ${negative.length})`);
  }
}

const OPENAI_AUTH_KEYS = new Set([
  "type",
  "client",
  "authorizationUrl",
  "tokenUrl",
  "registrationUrl",
  "authorizationServerBase",
  "resource",
  "baseScopes",
  "defaultScopes",
  "oidcEnabled",
  "oidcConfigurationUrl",
  "oidcUserinfoEndpoint",
  "oidcScopesSupported",
]);
const OPENAI_CLIENT_KEYS = new Set(["mode", "clientId", "tokenEndpointAuthMethod"]);
const OPENAI_AUTH_TYPES = new Set(["oauth", "mixed", "none", "api_key"]);
const OPENAI_CLIENT_MODES = new Set(["provided", "dcr", "cimd"]);
const OPENAI_TOKEN_AUTH_METHODS = new Set(["none", "client_secret_basic", "client_secret_post", "private_key_jwt"]);

function validateOpenAIAuth(auth, label) {
  if (!isObject(auth)) return fail(`${label} must be an object`);
  for (const key of Object.keys(auth)) if (!OPENAI_AUTH_KEYS.has(key)) fail(`${label} has unknown field "${key}"`);
  if (!OPENAI_AUTH_TYPES.has(auth.type)) fail(`${label}.type must be oauth, mixed, none or api_key`);
  if (auth.client !== undefined) {
    if (!isObject(auth.client)) fail(`${label}.client must be an object`);
    else {
      for (const key of Object.keys(auth.client))
        if (!OPENAI_CLIENT_KEYS.has(key)) fail(`${label}.client has unknown field "${key}"`);
      if (!OPENAI_CLIENT_MODES.has(auth.client.mode)) fail(`${label}.client.mode must be provided, dcr or cimd`);
      if (auth.client.mode === "provided" && typeof auth.client.clientId !== "string")
        fail(`${label}.client.clientId is required for mode provided`);
      if (auth.client.mode !== "provided" && auth.client.clientId !== undefined)
        fail(`${label}.client.clientId must be omitted for mode ${auth.client.mode}`);
      if (
        auth.client.tokenEndpointAuthMethod !== undefined &&
        !OPENAI_TOKEN_AUTH_METHODS.has(auth.client.tokenEndpointAuthMethod)
      ) {
        fail(`${label}.client.tokenEndpointAuthMethod is not supported`);
      }
    }
  }
  for (const key of ["authorizationUrl", "tokenUrl", "registrationUrl", "authorizationServerBase", "resource"]) {
    if (auth[key] !== undefined && !isHttps(auth[key])) fail(`${label}.${key} must use HTTPS`);
  }
  // OpenAI directory review requires both endpoints declared explicitly for OAuth.
  if (auth.type === "oauth") {
    for (const key of ["authorizationUrl", "tokenUrl"])
      if (auth[key] === undefined) fail(`${label}.${key} is required for OAuth`);
  }
  if (auth.client?.mode === "dcr" && auth.registrationUrl === undefined)
    fail(`${label}.registrationUrl is required for client.mode dcr`);
  for (const key of ["baseScopes", "defaultScopes", "oidcScopesSupported"]) {
    if (auth[key] !== undefined && !isStringArray(auth[key])) fail(`${label}.${key} must be an array of strings`);
  }
  if (auth.oidcEnabled !== undefined && typeof auth.oidcEnabled !== "boolean")
    fail(`${label}.oidcEnabled must be a boolean`);
  if (/clientSecret|client_secret|apiKey/i.test(JSON.stringify(auth)))
    fail(`${label} must not contain client secrets or API keys`);
}

function validateMcpManifest(m) {
  if (m.$schema !== MCP_SCHEMA) fail(`mcp.json $schema must be "${MCP_SCHEMA}"`);
  if (!isObject(m.mcpServers)) return fail("mcp.json mcpServers must be an object");
  const baseServerKeys = {
    "streamable-http": ["type", "url", "headers"],
    sse: ["type", "url", "headers"],
    stdio: ["type", "command", "args", "env", "cwd"],
  };
  for (const [name, server] of Object.entries(m.mcpServers)) {
    if (!isObject(server)) return fail(`mcp.json server "${name}" must be an object`);
    const type = server.type;
    const allowed = baseServerKeys[type];
    if (!allowed) return fail(`mcp.json server "${name}" has unsupported type "${type}"`);
    const allowedKeys =
      VARIANT === "openai" && (type === "streamable-http" || type === "sse") ? [...allowed, "extensions"] : allowed;
    for (const key of Object.keys(server))
      if (!allowedKeys.includes(key)) fail(`mcp.json server "${name}" has unknown field "${key}" for type ${type}`);
    if (type === "streamable-http" || type === "sse") {
      if (!isHttps(server.url)) fail(`mcp.json server "${name}" url must be an absolute HTTPS URL`);
    }
    if (type === "stdio" && (typeof server.command !== "string" || server.command.length < 1))
      fail(`mcp.json server "${name}" command is required`);
    if (server.headers !== undefined) {
      if (!isObject(server.headers) || Object.values(server.headers).some((value) => typeof value !== "string")) {
        fail(`mcp.json server "${name}" headers must be an object of strings`);
      }
    }
    if (server.extensions !== undefined) {
      if (VARIANT !== "openai") {
        fail(`mcp.json server "${name}" extensions are not allowed in the portable package`);
      } else if (!isObject(server.extensions)) {
        fail(`mcp.json server "${name}" extensions must be an object`);
      } else {
        for (const namespace of Object.keys(server.extensions))
          if (namespace !== "com.openai") fail(`mcp.json server "${name}" has unsupported extension "${namespace}"`);
        const openai = server.extensions["com.openai"];
        if (!isObject(openai)) fail(`mcp.json server "${name}" extensions["com.openai"] must be an object`);
        else {
          if (openai.auth === undefined) fail(`mcp.json server "${name}" requires extensions["com.openai"].auth`);
          else validateOpenAIAuth(openai.auth, `mcp.json server "${name}" extensions["com.openai"].auth`);
          if (openai.urlTemplates !== undefined && !isStringArray(openai.urlTemplates))
            fail(`mcp.json server "${name}" extensions["com.openai"].urlTemplates must be an array of strings`);
        }
      }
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
  const skillsDir = join(PLUGIN_DIR, "skills");
  const dirs = readdirSync(skillsDir).filter(
    (entry) => !entry.startsWith("_") && statSync(join(skillsDir, entry)).isDirectory(),
  );
  if (dirs.length === 0) fail("skills/: no skills found");
  if (dirs.length > LIMITS.skills) fail(`skills/: ${dirs.length} skills exceeds Perplexity limit of ${LIMITS.skills}`);
  return dirs;
}

function scanForSecrets(skillDirs) {
  for (const dir of skillDirs) {
    const src = join(PLUGIN_DIR, "skills", dir);
    for (const entry of readdirSync(src)) {
      const rel = `skills/${dir}/${entry}`;
      if (isSecretOrDev(rel)) fail(`skills contain forbidden path: ${rel}`);
    }
  }
  if (!existsSync(ICON_SRC)) fail("plugin/.claude-plugin/icon.png is missing");
}

function stagePackage(skillDirs, plugin, mcp) {
  rmSync(STAGING, { recursive: true, force: true });
  mkdirSync(STAGING, { recursive: true });
  writeFileSync(join(STAGING, "plugin.json"), `${JSON.stringify(plugin, null, 2)}\n`);
  writeFileSync(join(STAGING, "mcp.json"), `${JSON.stringify(mcp, null, 2)}\n`);
  for (const dir of skillDirs) {
    const src = join(PLUGIN_DIR, "skills", dir);
    const dst = join(STAGING, "skills", dir);
    mkdirSync(dst, { recursive: true });
    for (const entry of readdirSync(src)) {
      if (entry.startsWith(".")) continue;
      writeFileSync(join(dst, entry), readFileSync(join(src, entry)));
    }
  }
  mkdirSync(join(STAGING, "assets"), { recursive: true });
  writeFileSync(join(STAGING, ICON_ZIP_PATH), readFileSync(ICON_SRC));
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

function loadPluginManifest() {
  const source = readJson(PLUGIN_MANIFEST, "plugin/.claude-plugin/plugin.json");
  if (!source) return null;
  // Claude directory fields; the Agent Plugins schema rejects unknown fields.
  const base = { ...source };
  for (const key of ["icon", "privacyPolicyUrl"]) delete base[key];
  let manifest = base;
  if (VARIANT === "openai") {
    const extension = readJson(OPENAI_PLUGIN_EXTENSION, relative(ROOT, OPENAI_PLUGIN_EXTENSION));
    if (!extension) return null;
    manifest = {
      ...base,
      extensions: { ...(base.extensions ?? {}), ...(extension.extensions ?? {}) },
    };
  }
  validatePluginManifest(manifest);
  return manifest;
}

function loadMcpManifest() {
  const file = VARIANT === "openai" ? OPENAI_MCP : join(ROOT, "mcp.json");
  const manifest = readJson(file, relative(ROOT, file));
  if (!manifest) return null;
  validateMcpManifest(manifest);
  return manifest;
}

const plugin = loadPluginManifest();
const mcp = loadMcpManifest();
exitOnErrors();

const skillDirs = collectSkills();
scanForSecrets(skillDirs);
exitOnErrors();

stagePackage(skillDirs, plugin, mcp);
const files = walk(STAGING);
const bytes = checkLimitsAndSecrets(files);
exitOnErrors();

mkdirSync(DIST, { recursive: true });
zip(STAGING, OUT);
rmSync(STAGING, { recursive: true, force: true });

console.log(`ok  ${OUT}`);
console.log(
  `    ${VARIANT} package, ${skillDirs.length} skills, ${files.length} files, ${(bytes / 1024).toFixed(1)} KB unpacked`,
);
