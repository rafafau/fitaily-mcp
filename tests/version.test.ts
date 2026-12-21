import { describe, expect, it } from "vitest";
import pkg from "../package.json";
import plugin from "../plugin/.claude-plugin/plugin.json";
import { SERVER_VERSION } from "../src/config.js";

describe("version", () => {
  it("keeps the MCP serverInfo version in sync with package.json", () => {
    expect(SERVER_VERSION).toBe(pkg.version);
  });

  it("keeps the plugin manifest version in sync with package.json", () => {
    expect(plugin.version).toBe(pkg.version);
  });
});
