import type { McpServer } from "@modelcontextprotocol/server";
import { createRegisterTool } from "./define-tool.js";
import { EmptyInput } from "../schemas/common.js";
import { z } from "zod";
import { fitailyGet, fitailySend } from "../api/fitaily-client.js";
import type { McpAuth } from "../auth/verify.js";
import { jsonResult } from "../utils/result.js";

export function registerAgentMemoryTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  const registerTool = createRegisterTool(server, { auth, accessToken });
  registerTool(
    "list_agent_memory",
    {
      title: "List saved agent memory",
      description:
        "Lists the authenticated user's saved preferences and context. Use this to review what the assistant remembers.",
      inputSchema: EmptyInput,
      scope: "agent:read",
      access: "read",
    },
    async () => {
      return jsonResult(await fitailyGet(accessToken, "/agent-memory"));
    },
  );

  registerTool(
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
      scope: "agent:write",
      access: "destructive",
    },
    async (input) => {
      return jsonResult(await fitailySend(accessToken, "POST", "/agent-memory", input));
    },
  );

  registerTool(
    "delete_agent_memory",
    {
      title: "Delete agent memory",
      description:
        "DESTRUCTIVE: permanently delete one saved memory item by its id. Confirm the exact item with the user first.",
      inputSchema: z.object({ id: z.string().min(1) }),
      scope: "agent:write",
      access: "destructive",
    },
    async ({ id }) => {
      return jsonResult(await fitailySend(accessToken, "DELETE", `/agent-memory/${encodeURIComponent(id)}`));
    },
  );
}
