import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { fitailyGet, fitailySend } from "../api/fitaily-client.js";
import type { McpAuth } from "../auth/verify.js";
import { requireScope } from "../auth/verify.js";
import { JsonObjectOutput, jsonResult } from "../utils/result.js";

export function registerAgentMemoryTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  server.registerTool(
    "list_agent_memory",
    {
      title: "List saved agent memory",
      description:
        "Lists the authenticated user's saved preferences and context. Use this to review what the assistant remembers.",
      inputSchema: z.object({}),
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async () => {
      requireScope(auth, "agent:read");
      return jsonResult(await fitailyGet(accessToken, "/agent-memory"));
    },
  );

  server.registerTool(
    "save_agent_memory",
    {
      title: "Save agent memory",
      description:
        "WRITE: save or update a durable user preference or context item only when the user explicitly asks. Never store credentials or inferred medical details.",
      inputSchema: z.object({
        category: z.enum(["preference", "context"]),
        memoryKey: z.string().min(1).max(80),
        value: z.string().min(1).max(500),
      }),
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (input) => {
      requireScope(auth, "agent:write");
      return jsonResult(await fitailySend(accessToken, "POST", "/agent-memory", input));
    },
  );

  server.registerTool(
    "delete_agent_memory",
    {
      title: "Delete agent memory",
      description:
        "DESTRUCTIVE: permanently delete one saved memory item by its id. Confirm the exact item with the user first.",
      inputSchema: z.object({ id: z.string().min(1) }),
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      requireScope(auth, "agent:write");
      return jsonResult(await fitailySend(accessToken, "DELETE", `/agent-memory/${encodeURIComponent(id)}`));
    },
  );
}
