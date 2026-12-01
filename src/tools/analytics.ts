import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { fitailyGet } from "../api/fitaily-client.js";
import type { McpAuth } from "../auth/verify.js";
import { requireScope } from "../auth/verify.js";
import { JsonObjectOutput, jsonResult } from "../utils/result.js";

export function registerAnalyticsTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  server.registerTool(
    "get_available_metrics",
    {
      title: "Available analytics metrics",
      description: "Returns the metric IDs, units and supported aggregations available to analytics and dashboards.",
      inputSchema: z.object({}),
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async () => {
      requireScope(auth, "analytics:read");
      const data = await fitailyGet(accessToken, "/analytics/metrics");
      return jsonResult(data);
    },
  );

  server.registerTool(
    "get_available_dimensions",
    {
      title: "Available analytics dimensions",
      description: "Returns supported dashboard time dimensions.",
      inputSchema: z.object({}),
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async () => {
      requireScope(auth, "analytics:read");
      const data = await fitailyGet(accessToken, "/analytics/dimensions");
      return jsonResult(data);
    },
  );

  const periodSchema = z.object({
    metric: z.string().min(1),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  });

  server.registerTool(
    "get_metric_analytics",
    {
      title: "Metric analytics",
      description: "Returns a metric series and freshness metadata for a fixed date range.",
      inputSchema: periodSchema,
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (input: z.infer<typeof periodSchema>) => {
      requireScope(auth, "analytics:read");
      const data = await fitailyGet(accessToken, "/analytics/metric-trend", {
        metric: input.metric,
        from: input.from,
        to: input.to,
      });
      return jsonResult(data);
    },
  );

  server.registerTool(
    "compare_periods",
    {
      title: "Compare periods",
      description: "Compares a metric between two inclusive date ranges.",
      inputSchema: z.object({
        metric: z.string().min(1),
        firstFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        firstTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        secondFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        secondTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      }),
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (input) => {
      requireScope(auth, "analytics:read");
      const [first, second] = await Promise.all([
        fitailyGet(accessToken, "/analytics/metric-trend", {
          metric: input.metric,
          from: input.firstFrom,
          to: input.firstTo,
        }),
        fitailyGet(accessToken, "/analytics/metric-trend", {
          metric: input.metric,
          from: input.secondFrom,
          to: input.secondTo,
        }),
      ]);
      return jsonResult({ metric: input.metric, first, second });
    },
  );

  server.registerTool(
    "get_correlations",
    {
      title: "Metric correlation",
      description:
        "Returns Pearson correlation between two metrics using only paired observations. It does not imply causation.",
      inputSchema: z.object({
        x: z.string().min(1),
        y: z.string().min(1),
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      }),
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (input) => {
      requireScope(auth, "analytics:read");
      const data = await fitailyGet(accessToken, "/analytics/correlations", input);
      return jsonResult(data);
    },
  );
}
