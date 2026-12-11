import type { McpServer } from "@modelcontextprotocol/server";
import { createRegisterTool } from "./define-tool.js";
import { EmptyInput, IsoDateOptional } from "../schemas/common.js";
import { z } from "zod";
import { fitailyGet, fitailySend } from "../api/fitaily-client.js";
import type { McpAuth } from "../auth/verify.js";
import { jsonResult } from "../utils/result.js";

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
    from: IsoDateOptional,
    to: IsoDateOptional,
  }),
  layout: z.object({ columns: z.literal(12) }),
  widgets: z.array(widgetSchema).min(1).max(20),
});

export function registerDashboardTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  const registerTool = createRegisterTool(server, { auth, accessToken });
  registerTool(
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
      scope: "dashboards:write",
      access: "write",
    },
    async (input) => {
      const data = await fitailySend(accessToken, "POST", "/dashboards", input);
      return jsonResult(data);
    },
  );

  registerTool(
    "get_dashboard_data",
    {
      title: "Get dashboard data",
      description:
        "Gets a private dashboard's configuration and its computed widget data (by dashboardId). For today's headline numbers use get_dashboard_summary instead.",
      inputSchema: z.object({ dashboardId: z.string().min(1) }),
      scope: "dashboards:read",
      access: "read",
    },
    async (input) => {
      const data = await fitailyGet(accessToken, `/dashboards/${encodeURIComponent(input.dashboardId)}/data`);
      return jsonResult(data);
    },
  );

  registerTool(
    "list_dashboards",
    {
      title: "List dashboards",
      description: "Lists dashboards owned by the authenticated user.",
      inputSchema: EmptyInput,
      scope: "dashboards:read",
      access: "read",
    },
    async () => {
      const data = await fitailyGet(accessToken, "/dashboards");
      return jsonResult(data);
    },
  );

  registerTool(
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
      scope: "dashboards:write",
      access: "destructive",
    },
    async (input) => {
      const { dashboardId, ...body } = input;
      const data = await fitailySend(accessToken, "PUT", `/dashboards/${encodeURIComponent(dashboardId)}`, body);
      return jsonResult(data);
    },
  );

  registerTool(
    "delete_dashboard",
    {
      title: "Delete dashboard",
      description: "Permanently deletes a dashboard after explicit user confirmation.",
      inputSchema: z.object({ dashboardId: z.string().min(1) }),
      scope: "dashboards:write",
      access: "destructive",
    },
    async (input) => {
      await fitailySend(accessToken, "DELETE", `/dashboards/${encodeURIComponent(input.dashboardId)}`);
      return jsonResult({ deleted: true, dashboardId: input.dashboardId });
    },
  );
}
