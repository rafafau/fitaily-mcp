import type { McpServer } from "@modelcontextprotocol/server";
import { createRegisterTool } from "./define-tool.js";
import { EmptyInput, IsoDate } from "../schemas/common.js";
import { z } from "zod";
import { fitailyGet } from "../api/fitaily-client.js";
import type { McpAuth } from "../auth/verify.js";
import { jsonResult } from "../utils/result.js";

export function registerAnalyticsTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  const registerTool = createRegisterTool(server, { auth, accessToken });
  registerTool(
    "get_available_metrics",
    {
      title: "Available analytics metrics",
      description: "Returns the metric IDs, units and supported aggregations available to analytics and dashboards.",
      inputSchema: EmptyInput,
      scope: "analytics:read",
      access: "read",
    },
    async () => {
      const data = await fitailyGet(accessToken, "/analytics/metrics");
      return jsonResult(data);
    },
  );

  registerTool(
    "get_available_dimensions",
    {
      title: "Available analytics dimensions",
      description: "Returns supported dashboard time dimensions.",
      inputSchema: EmptyInput,
      scope: "analytics:read",
      access: "read",
    },
    async () => {
      const data = await fitailyGet(accessToken, "/analytics/dimensions");
      return jsonResult(data);
    },
  );

  registerTool(
    "get_correlations",
    {
      title: "Metric correlation",
      description:
        "Returns Pearson correlation between two metrics using only paired observations. It does not imply causation.",
      inputSchema: z.object({
        x: z.string().min(1),
        y: z.string().min(1),
        from: IsoDate,
        to: IsoDate,
      }),
      scope: "analytics:read",
      access: "read",
    },
    async (input) => {
      const data = await fitailyGet(accessToken, "/analytics/correlations", input);
      return jsonResult(data);
    },
  );
}
