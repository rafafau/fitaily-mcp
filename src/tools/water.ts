import type { McpServer } from "@modelcontextprotocol/server";
import { createRegisterTool } from "./define-tool.js";
import { fitailyGet, fitailySend } from "../api/fitaily-client.js";
import { z } from "zod";
import { listOf, type CreatedEntity, type WaterDay } from "../api/types.js";
import type { McpAuth } from "../auth/verify.js";
import { WaterHistoryInput, LogWaterInput, DeleteWaterInput } from "../schemas/common.js";
import { addDays, atNoon, today } from "../utils/dates.js";
import { jsonResult } from "../utils/result.js";

export function registerWaterTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  const registerTool = createRegisterTool(server, { auth, accessToken });
  registerTool(
    "get_water_history",
    {
      title: "Water history",
      description:
        "Daily water totals and the entries behind them (newest first), for the 7 days or, with an earlier `from`, up to 30 days ending at `to`. Pass `to` as the user's own today.",
      inputSchema: WaterHistoryInput,
      scope: "nutrition:read",
      access: "read",
    },
    async (input: z.infer<typeof WaterHistoryInput>) => {
      // The backend answers in whole days: the last 7 or 30, ending at `date`.
      const weekStart = addDays(input.to ?? today(), -6);
      const res = await fitailyGet<unknown>(accessToken, "/water/history", {
        period: input.from && input.from < weekStart ? "month" : "week",
        date: input.to,
      });
      const days = listOf<WaterDay>(res).filter((d) => !input.from || d.date >= input.from);
      const entries = days
        .flatMap((d) => d.entries)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
        .slice(0, input.limit ?? 30);
      return jsonResult({
        days: days.map((d) => ({ date: d.date, total_ml: d.total, goal_ml: d.goal })),
        entries: entries.map((e) => ({ id: e.id, amount_ml: e.amount, date: e.date, time: e.timestamp })),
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
        timestamp: atNoon(input.date),
        // The day as the user wrote it, so an offset around midnight cannot move the drink.
        date: input.localDate ?? input.date?.slice(0, 10),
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
