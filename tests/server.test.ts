import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { sign } from "jsonwebtoken";
import type { Express } from "express";
import {
  SERVER_DESCRIPTION,
  SERVER_INSTRUCTIONS,
  SERVER_TITLE,
  SERVER_VERSION,
  SERVER_ICONS,
  WEBSITE_URL,
} from "../src/config.js";
import { STARTER_PROMPTS } from "../src/prompts/starters.js";

process.env.JWT_SECRET = "test-secret";
process.env.MCP_RESOURCE_URL = "https://mcp.example.com/mcp";
process.env.OAUTH_ISSUER = "https://issuer.example.com";
process.env.RATE_LIMIT_MAX = "10000";
process.env.MCP_USER_RATE_LIMIT_MAX = "10000";
process.env.ACCESS_LOG = "false";

const SECRET = "test-secret";
const RESOURCE = "https://mcp.example.com/mcp";

function bearer(overrides: Record<string, unknown> = {}): string {
  const token = sign({ userId: "u1", scope: "nutrition:read", aud: RESOURCE, ...overrides }, SECRET, {
    expiresIn: "15m",
    algorithm: "HS256",
  } as any);
  return `Bearer ${token}`;
}

let app: Express;

function parseRpc(res: { text: string; body: any }): any {
  return res.text && res.text.includes("data: ") ? JSON.parse(res.text.split("data: ")[1]) : res.body;
}

beforeAll(async () => {
  app = (await import("../src/server")).default;
});

describe("service endpoints", () => {
  it("reports health with the package version", async () => {
    const res = await request(app).get("/health").expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.version).toBe(SERVER_VERSION);
  });

  it("serves RFC 9728 protected resource metadata", async () => {
    const res = await request(app).get("/.well-known/oauth-protected-resource").expect(200);
    expect(res.body.resource).toBe(RESOURCE);
    expect(res.body.authorization_servers).toEqual(["https://issuer.example.com"]);
    expect(res.body.scopes_supported).toContain("nutrition:write");
    expect(res.body.scopes_supported).toContain("agent:write");
    expect(res.body.bearer_methods_supported).toEqual(["header"]);
  });

  it("serves the path-suffixed metadata document", async () => {
    const res = await request(app).get("/.well-known/oauth-protected-resource/mcp").expect(200);
    expect(res.body.resource).toBe(RESOURCE);
  });

  it("serves RFC 8414 authorization server metadata", async () => {
    const res = await request(app).get("/.well-known/oauth-authorization-server").expect(200);
    expect(res.body.issuer).toBe("https://issuer.example.com");
    expect(res.body.token_endpoint).toBe("https://issuer.example.com/api/oauth/token");
    expect(res.body.code_challenge_methods_supported).toEqual(["S256"]);
  });
});

describe("POST /mcp auth", () => {
  it("rejects requests without a token and advertises the metadata URL", async () => {
    const res = await request(app).post("/mcp").send({}).expect(401);
    expect(res.body.error).toMatch(/bearer token/i);
    expect(res.headers["www-authenticate"]).toContain("resource_metadata=");
    expect(res.headers["www-authenticate"]).toContain("/.well-known/oauth-protected-resource");
  });

  it("rejects a token minted for another audience", async () => {
    const res = await request(app)
      .post("/mcp")
      .set("Authorization", bearer({ aud: "https://evil.test/mcp" }))
      .send({})
      .expect(403);
    expect(res.body.error).toMatch(/audience/i);
  });

  it("rejects a token signed with another secret", async () => {
    const token = sign({ userId: "u1", scope: "nutrition:read", aud: RESOURCE }, "other-secret", {
      expiresIn: "15m",
      algorithm: "HS256",
    } as any);
    await request(app).post("/mcp").set("Authorization", `Bearer ${token}`).send({}).expect(401);
  });

  it("returns JSON (not HTML) for a malformed body", async () => {
    const res = await request(app)
      .post("/mcp")
      .set("Authorization", bearer())
      .set("Content-Type", "application/json")
      .send("{not-json")
      .expect(400);
    expect(res.body.error).toMatch(/malformed/i);
  });

  it("answers GET /mcp with 405 and an Allow header", async () => {
    const res = await request(app).get("/mcp").expect(405);
    expect(res.headers.allow).toBe("POST");
  });

  it("completes an initialize handshake", async () => {
    const res = await request(app)
      .post("/mcp")
      .set("Authorization", bearer())
      .set("Accept", "application/json, text/event-stream")
      .send({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "vitest", version: "1.0.0" },
        },
      })
      .expect(200);
    const body = parseRpc(res);
    expect(body.result.serverInfo.name).toBe("fitaily");
    expect(body.result.serverInfo.version).toBe(SERVER_VERSION);
    expect(body.result.serverInfo.title).toBe(SERVER_TITLE);
    expect(body.result.serverInfo.description).toBe(SERVER_DESCRIPTION);
    expect(body.result.serverInfo.websiteUrl).toBe(WEBSITE_URL);
    expect(body.result.serverInfo.icons).toEqual(SERVER_ICONS);
    expect(body.result.instructions).toBe(SERVER_INSTRUCTIONS);
    expect(body.result.capabilities.prompts).toBeDefined();
  });

  it("lists all ten starter prompts over MCP", async () => {
    const res = await request(app)
      .post("/mcp")
      .set("Authorization", bearer())
      .set("Accept", "application/json, text/event-stream")
      .send({ jsonrpc: "2.0", id: 2, method: "prompts/list", params: {} })
      .expect(200);
    const prompts = parseRpc(res).result.prompts;
    expect(prompts).toHaveLength(10);
    expect(prompts.map((prompt: { name: string }) => prompt.name)).toEqual(
      STARTER_PROMPTS.map((prompt) => prompt.name),
    );
    for (const prompt of prompts) {
      expect(prompt.title).toBeTruthy();
      expect(prompt.description).toBeTruthy();
    }
  });

  it("lists every tool with a title and explicit behavior annotations", async () => {
    const res = await request(app)
      .post("/mcp")
      .set("Authorization", bearer())
      .set("Accept", "application/json, text/event-stream")
      .send({ jsonrpc: "2.0", id: 3, method: "tools/list", params: {} })
      .expect(200);
    const tools = parseRpc(res).result.tools;
    expect(tools).toHaveLength(83);
    for (const tool of tools) {
      expect(tool.title).toBeTruthy();
      expect(typeof tool.annotations?.readOnlyHint).toBe("boolean");
      expect(typeof tool.annotations?.destructiveHint).toBe("boolean");
      expect(typeof tool.annotations?.openWorldHint).toBe("boolean");
    }
    const writes = tools.filter((tool: any) => tool.annotations?.readOnlyHint === false);
    expect(writes.length).toBeGreaterThan(0);
    for (const tool of writes) {
      expect(tool.inputSchema.properties.confirmationId, tool.name).toMatchObject({
        type: "string",
      });
      expect(tool.inputSchema.required ?? [], tool.name).not.toContain("confirmationId");
    }
    expect(tools.map((tool: { name: string }) => tool.name)).toEqual(
      expect.arrayContaining(["list_agent_memory", "save_agent_memory", "delete_agent_memory"]),
    );
  });
});

describe("tools over the wire", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("advertises an output schema for every tool", async () => {
    const res = await request(app)
      .post("/mcp")
      .set("Authorization", bearer())
      .set("Accept", "application/json, text/event-stream")
      .send({ jsonrpc: "2.0", id: 2, method: "tools/list" })
      .expect(200);
    const body = parseRpc(res);
    expect(body.result.tools).toHaveLength(83);
    for (const tool of body.result.tools) {
      expect(tool.outputSchema, tool.name).toMatchObject({ type: "object" });
    }
  });

  it("returns structuredContent alongside the text block", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: { dailyCaloriesGoal: 2200, proteinGoal: 150 } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    const res = await request(app)
      .post("/mcp")
      .set("Authorization", bearer())
      .set("Accept", "application/json, text/event-stream")
      .send({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "get_nutrition_goals", arguments: {} },
      })
      .expect(200);
    const body = parseRpc(res);
    expect(body.result.isError).not.toBe(true);
    expect(body.result.structuredContent).toEqual({ dailyCaloriesGoal: 2200, proteinGoal: 150 });
    expect(JSON.parse(body.result.content[0].text)).toEqual(body.result.structuredContent);
  });

  it("requires server approval before a mutating tool reaches the backend", async () => {
    const requests: Array<{ url: string; method: string; body: any }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: URL, init: any) => {
        const requestData = {
          url: String(url),
          method: init?.method ?? "GET",
          body: init?.body ? JSON.parse(init.body) : undefined,
        };
        requests.push(requestData);
        if (requestData.url.endsWith("/mcp/confirmations")) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                id: "confirmation-1",
                approvalUrl: "https://fitaily.com/mcp/confirmations/confirmation-1",
                expiresAt: "2026-11-30T17:20:00.000Z",
              },
            }),
            { status: 201, headers: { "content-type": "application/json" } },
          );
        }
        if (requestData.url.endsWith("/mcp/confirmations/confirmation-1/consume")) {
          return new Response(JSON.stringify({ success: true, data: { consumed: true } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        if (requestData.url.endsWith("/dashboards")) {
          return new Response(JSON.stringify({ success: true, data: { id: "dashboard-1" } }), {
            status: 201,
            headers: { "content-type": "application/json" },
          });
        }
        throw new Error(`Unexpected backend request: ${requestData.url}`);
      }),
    );

    const authorization = bearer({
      scope: "dashboards:read dashboards:write",
    });
    const config = {
      schemaVersion: 1,
      title: "Weekly",
      period: { type: "rolling", days: 30 },
      layout: { columns: 12 },
      widgets: [
        {
          id: "weight",
          type: "line_chart",
          title: "Weight",
          metric: "body.weight",
          columns: 12,
        },
      ],
    };

    const pending = await request(app)
      .post("/mcp")
      .set("Authorization", authorization)
      .set("Accept", "application/json, text/event-stream")
      .send({
        jsonrpc: "2.0",
        id: 8,
        method: "tools/call",
        params: {
          name: "create_dashboard",
          arguments: { name: "Weekly", config, clientRequestId: "req-1" },
        },
      })
      .expect(200);
    const pendingResult = parseRpc(pending).result.structuredContent;
    expect(pendingResult).toMatchObject({
      status: "confirmation_required",
      confirmationId: "confirmation-1",
      approvalUrl: "https://fitaily.com/mcp/confirmations/confirmation-1",
    });
    expect(requests.map((call) => call.url)).toEqual([expect.stringContaining("/mcp/confirmations")]);

    const executed = await request(app)
      .post("/mcp")
      .set("Authorization", authorization)
      .set("Accept", "application/json, text/event-stream")
      .send({
        jsonrpc: "2.0",
        id: 9,
        method: "tools/call",
        params: {
          name: "create_dashboard",
          arguments: {
            name: "Weekly",
            config,
            confirmationId: "confirmation-1",
            clientRequestId: "req-1",
          },
        },
      })
      .expect(200);

    expect(parseRpc(executed).result.structuredContent).toEqual({ id: "dashboard-1" });
    expect(requests.map((call) => call.url)).toEqual([
      expect.stringContaining("/mcp/confirmations"),
      expect.stringContaining("/mcp/confirmations/confirmation-1/consume"),
      expect.stringContaining("/dashboards"),
    ]);
  });
});
