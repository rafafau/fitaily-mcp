import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { fitailyGet, fitailySend } from "../api/fitaily-client.js";
import type { McpAuth } from "../auth/verify.js";
import { requireScope } from "../auth/verify.js";
import { JsonObjectOutput, jsonResult } from "../utils/result.js";

const widgetSchema = z.object({
  id: z.string().min(1).max(80),
  type: z.enum(["metric", "line_chart", "bar_chart"]),
  title: z.string().min(1).max(120),
  metric: z.string().min(1).max(120),
  aggregation: z.enum(["sum", "average", "latest", "min", "max"]).optional(),
  columns: z.number().int().min(1).max(12),
});

const dashboardConfigSchema = z.object({
  schemaVersion: z.literal(1),
  title: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  period: z.object({
    type: z.enum(["fixed", "rolling"]),
    days: z.number().int().min(1).max(366).optional(),
    from: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    to: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  }),
  layout: z.object({ columns: z.literal(12) }),
  widgets: z.array(widgetSchema).min(1).max(20),
});

export function registerDashboardTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  server.registerTool(
    "create_dashboard",
    {
      title: "Create dashboard",
      description:
        "Creates a private persisted dashboard. Requires explicit user confirmation and dashboards:write. Generate clientRequestId once per user request and reuse it for retries.",
      inputSchema: z.object({
        name: z.string().min(1).max(120),
        description: z.string().max(500).optional(),
        config: dashboardConfigSchema,
        clientRequestId: z.string().min(1).max(128),
      }),
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (input) => {
      requireScope(auth, "dashboards:write");
      const data = await fitailySend(accessToken, "POST", "/dashboards", input);
      return jsonResult(data);
    },
  );

  server.registerTool(
    "get_dashboard",
    {
      title: "Get dashboard",
      description: "Gets a private dashboard configuration and its widget data.",
      inputSchema: z.object({ dashboardId: z.string().min(1) }),
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (input) => {
      requireScope(auth, "dashboards:read");
      const data = await fitailyGet(accessToken, `/dashboards/${encodeURIComponent(input.dashboardId)}/data`);
      return jsonResult(data);
    },
  );

  server.registerTool(
    "list_dashboards",
    {
      title: "List dashboards",
      description: "Lists dashboards owned by the authenticated user.",
      inputSchema: z.object({}),
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async () => {
      requireScope(auth, "dashboards:read");
      const data = await fitailyGet(accessToken, "/dashboards");
      return jsonResult(data);
    },
  );

  server.registerTool(
    "update_dashboard",
    {
      title: "Update dashboard",
      description: "Updates a dashboard. expectedVersion is required to prevent overwriting newer changes.",
      inputSchema: z.object({
        dashboardId: z.string().min(1),
        name: z.string().min(1).max(120).optional(),
        description: z.string().max(500).optional(),
        config: dashboardConfigSchema.optional(),
        expectedVersion: z.number().int().min(1),
      }),
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (input) => {
      requireScope(auth, "dashboards:write");
      const { dashboardId, ...body } = input;
      const data = await fitailySend(accessToken, "PUT", `/dashboards/${encodeURIComponent(dashboardId)}`, body);
      return jsonResult(data);
    },
  );

  server.registerTool(
    "delete_dashboard",
    {
      title: "Delete dashboard",
      description: "Permanently deletes a dashboard after explicit user confirmation.",
      inputSchema: z.object({ dashboardId: z.string().min(1) }),
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (input) => {
      requireScope(auth, "dashboards:write");
      await fitailySend(accessToken, "DELETE", `/dashboards/${encodeURIComponent(input.dashboardId)}`);
      return jsonResult({ deleted: true, dashboardId: input.dashboardId });
    },
  );
}
