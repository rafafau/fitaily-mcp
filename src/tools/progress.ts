import type { McpServer } from "@modelcontextprotocol/server";
import { createRegisterTool } from "./define-tool.js";
import { z } from "zod";
import { fitailyGet, fitailySend } from "../api/fitaily-client.js";
import { listOf, type CreatedEntity, type Goal, type Measurement, type TrendPoint } from "../api/types.js";
import type { McpAuth } from "../auth/verify.js";
import {
  ProgressSummaryInput,
  MeasurementHistoryInput,
  AddMeasurementInput,
  AddGoalInput,
  UpdateGoalInput,
  EmptyInput,
} from "../schemas/common.js";
import { rangeParams, resolvePeriod } from "../utils/dates.js";
import { jsonResult } from "../utils/result.js";
import { convertWeight, getUserUnits, isImperial } from "../utils/units.js";

export function registerProgressTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  const registerTool = createRegisterTool(server, { auth, accessToken });
  registerTool(
    "get_progress_summary",
    {
      title: "Progress summary",
      description: "Weight trend and latest measurement. Defaults to the last 30 days.",
      inputSchema: ProgressSummaryInput,
      scope: "progress:read",
      access: "read",
    },
    async (input: z.infer<typeof ProgressSummaryInput>) => {
      const { from, to } = resolvePeriod(input.from, input.to);
      const unitsPromise = getUserUnits(accessToken);
      const [trends, latest] = await Promise.all([
        fitailyGet<{ trends?: TrendPoint[] }>(accessToken, "/measurements/trends", {
          startDate: from,
          endDate: to,
        }).catch(() => ({
          trends: [],
        })),
        fitailyGet<Measurement | null>(accessToken, "/measurements/latest").catch(() => null),
      ]);
      const units = await unitsPromise;
      const imperial = isImperial(units);
      return jsonResult({
        from,
        to,
        units,
        weight_kg: (trends.trends ?? [])
          .map((p) => ({ date: p.date, weight: p.weight }))
          .filter((p) => p.weight != null),
        weight_lbs: imperial
          ? (trends.trends ?? [])
              .map((p) => ({ date: p.date, weight: convertWeight(p.weight, true) }))
              .filter((p) => p.weight != null)
          : null,
        latest_weight_kg: latest?.weight ?? null,
        latest_weight_lbs: imperial ? convertWeight(latest?.weight ?? null, true) : null,
        latest_date: latest?.date ?? null,
      });
    },
  );

  registerTool(
    "get_measurement_history",
    {
      title: "Measurement history",
      description: "Body measurements (weight, body fat, muscle, circumferences) over a range.",
      inputSchema: MeasurementHistoryInput,
      scope: "progress:read",
      access: "read",
    },
    async (input: z.infer<typeof MeasurementHistoryInput>) => {
      const unitsPromise = getUserUnits(accessToken);
      const params = { limit: input.limit ?? 30, ...rangeParams(input.from, input.to) };
      const res = await fitailyGet<unknown>(accessToken, "/measurements", params);
      const list = listOf<Measurement>(res, "measurements", "items", "entries");
      const units = await unitsPromise;
      const imperial = isImperial(units);
      return jsonResult({
        measurements: list.slice(0, input.limit ?? 30).map((m) => ({
          id: m.id,
          date: m.date,
          weight_kg: m.weight ?? null,
          weight_lbs: imperial ? convertWeight(m.weight ?? null, true) : null,
          body_fat_pct: m.bodyFat ?? null,
          muscle_kg: m.muscleMassKg ?? null,
        })),
      });
    },
  );

  registerTool(
    "get_goals",
    {
      title: "Progress goals",
      description: "User goals with current vs target values.",
      inputSchema: EmptyInput,
      scope: "progress:read",
      access: "read",
    },
    async () => {
      const res = await fitailyGet<unknown>(accessToken, "/goals", {});
      const list = listOf<Goal>(res, "goals", "items", "entries");
      return jsonResult({
        goals: list.map((g) => ({
          id: g.id,
          type: g.type,
          name: g.name,
          current: g.currentValue ?? null,
          target: g.targetValue,
          unit: g.unit ?? null,
          active: g.isActive,
          completed: g.isCompleted,
        })),
      });
    },
  );

  registerTool(
    "add_measurement",
    {
      title: "Log a measurement",
      description:
        "WRITE: log a body measurement (weight and/or composition). For a body composition report (InBody, Tanita, DEXA) send every value printed on it in ONE call, with the report's own test date, and skip what is not printed. An explicit request to log it is consent — call it without asking again; otherwise show the value with unit and wait for agreement.",
      inputSchema: AddMeasurementInput,
      scope: "progress:write",
      access: "write",
    },
    async (input: z.infer<typeof AddMeasurementInput>) => {
      // A bare date becomes noon UTC, so it stays that day in any time zone.
      const date = input.date?.length === 10 ? `${input.date}T12:00:00Z` : input.date;
      const created = await fitailySend<CreatedEntity>(accessToken, "POST", "/measurements", {
        ...input,
        date,
      });
      return jsonResult({ id: created.id ?? null, date: created.date ?? null });
    },
  );

  registerTool(
    "add_goal",
    {
      title: "Add a goal",
      description:
        "WRITE: create a goal (weight, workouts, custom). An explicit request to add it is consent — call it without asking again; otherwise show the goal and wait for agreement.",
      inputSchema: AddGoalInput,
      scope: "progress:write",
      access: "write",
    },
    async (input: z.infer<typeof AddGoalInput>) => {
      const created = await fitailySend<CreatedEntity>(accessToken, "POST", "/goals", input);
      return jsonResult({ id: created.id ?? null, name: input.name });
    },
  );

  registerTool(
    "update_goal",
    {
      title: "Update a goal",
      description: "WRITE: update a goal (values, completion). Confirm with the user first.",
      inputSchema: UpdateGoalInput,
      scope: "progress:write",
      access: "destructive",
    },
    async (input: z.infer<typeof UpdateGoalInput>) => {
      const { id, ...patch } = input;
      const updated = await fitailySend<CreatedEntity>(accessToken, "PUT", `/goals/${id}`, patch);
      return jsonResult({ id: updated.id ?? id });
    },
  );
}
