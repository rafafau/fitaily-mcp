import type { McpServer } from "@modelcontextprotocol/server";
import { createRegisterTool } from "./define-tool.js";
import { fitailyGet, fitailySend } from "../api/fitaily-client.js";
import { z } from "zod";
import { listOf, type CreatedEntity, type WaterEntry } from "../api/types.js";
import type { McpAuth } from "../auth/verify.js";
import { WaterHistoryInput, LogWaterInput, DeleteWaterInput } from "../schemas/common.js";
import { rangeParams } from "../utils/dates.js";
import { jsonResult } from "../utils/result.js";

export function registerWaterTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  const registerTool = createRegisterTool(server, { auth, accessToken });
  registerTool(
    "get_water_history",
    {
      title: "Water history",
      description: "Water intake entries over a date range.",
      inputSchema: WaterHistoryInput,
      scope: "nutrition:read",
      access: "read",
    },
    async (input: z.infer<typeof WaterHistoryInput>) => {
      const params = { limit: input.limit ?? 30, ...rangeParams(input.from, input.to) };
      const res = await fitailyGet<unknown>(accessToken, "/water/history", params);
      const list = listOf<WaterEntry>(res, "entries", "items", "history");
      return jsonResult({
        entries: list.slice(0, input.limit ?? 30).map((e) => ({
          id: e.id,
          amount_ml: e.amount,
          date: e.date || e.createdAt || null,
        })),
      });
    },
  );

  registerTool(
    "log_water",
    {
      title: "Log water",
      description:
        "WRITE: log water intake in milliliters. An explicit request to log it is consent — call it without asking again; otherwise propose the amount and wait for agreement.",
      inputSchema: LogWaterInput,
      scope: "nutrition:write",
      access: "write",
    },
    async (input: z.infer<typeof LogWaterInput>) => {
      const created = await fitailySend<CreatedEntity>(accessToken, "POST", "/water/log", {
        amount: input.amountMl,
        timestamp: input.date,
        date: input.localDate,
      });
      return jsonResult({ id: created.id ?? null, amount_ml: input.amountMl });
    },
  );

  registerTool(
    "delete_water_entry",
    {
      title: "Delete water entry",
      description: "WRITE: delete a water entry by id. Confirm with the user first.",
      inputSchema: DeleteWaterInput,
      scope: "nutrition:write",
      access: "destructive",
    },
    async (input: z.infer<typeof DeleteWaterInput>) => {
      await fitailySend(accessToken, "DELETE", `/water/${input.id}`);
      return jsonResult({ deleted: input.id });
    },
  );
}
