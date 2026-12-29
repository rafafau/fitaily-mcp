import type { McpServer } from "@modelcontextprotocol/server";
import { createRegisterTool } from "./define-tool.js";
import { z } from "zod";
import { fitailyGet, fitailySend } from "../api/fitaily-client.js";
import {
  listOf,
  type ActivityStats,
  type ActivityTotals,
  type Forecast,
  type Goal,
  type GoalProgress,
  type MeasurementStats,
  type MetricTrend,
  type NutritionHistoryRow,
  type NutritionStats,
  type Workout,
} from "../api/types.js";
import { requireScope, type McpAuth } from "../auth/verify.js";
import {
  NutritionStatsInput,
  ActivityStatsInput,
  MeasurementStatsInput,
  NutritionHistoryInput,
  MetricTrendInput,
  ForecastInput,
  EmptyInput,
} from "../schemas/common.js";
import { dayCount, endOfDay, resolvePeriod } from "../utils/dates.js";
import { jsonResult } from "../utils/result.js";
import { round } from "../utils/numbers.js";
import { workoutsBetween } from "../utils/workouts.js";
import { convertWeight, convertWeightStats, getUserUnits, isImperial } from "../utils/units.js";

/**
 * Period aggregates (nutrition / activity / measurements).
 * Separate from the raw history tools: these answer "how did the week go".
 */
/** Averaged here: the API counts a range that ends at 23:59 as one day more. */
function perDay(totals: object | undefined, days: number): Record<string, number> | null {
  if (!totals) return null;
  return Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, round(Number(v) / days, 1) ?? 0]));
}

/** The API sums durations in seconds. */
function inMinutes({ duration, caloriesBurned, distance, count }: ActivityTotals) {
  return {
    duration_min: Math.round((duration ?? 0) / 60),
    calories_burned: caloriesBurned ?? 0,
    distance_km: distance ?? 0,
    ...(count === undefined ? {} : { count }),
  };
}

/**
 * `/activity/stats` leaves out strength workouts logged in Fitaily, so they are
 * added here. A workout linked to an activity is already counted by the API.
 */
function withStrength(stats: ActivityStats | undefined, workouts: Workout[]) {
  const totals = stats?.totals ? inMinutes(stats.totals) : null;
  const byType = stats?.byType
    ? Object.fromEntries(Object.entries(stats.byType).map(([type, t]) => [type, inMinutes(t)]))
    : null;
  const own = workouts.filter((w) => w.status === "COMPLETED" && !w.activityId);
  if (!own.length) return { totals, byType };
  const strength = {
    duration_min: own.reduce((sum, w) => sum + (w.duration ?? 0), 0),
    calories_burned: Math.round(own.reduce((sum, w) => sum + (w.burnedCalories ?? 0), 0)),
    distance_km: 0,
    count: own.length,
  };
  return {
    totals: {
      ...totals,
      duration_min: (totals?.duration_min ?? 0) + strength.duration_min,
      calories_burned: (totals?.calories_burned ?? 0) + strength.calories_burned,
      distance_km: totals?.distance_km ?? 0,
    },
    byType: { ...byType, strength_workout: strength },
  };
}

export function registerStatsTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  const registerTool = createRegisterTool(server, { auth, accessToken });
  registerTool(
    "get_nutrition_stats",
    {
      title: "Nutrition statistics",
      description:
        "Nutrition aggregates over a period: totals, daily averages and entries per meal type. Defaults to the last 30 days.",
      inputSchema: NutritionStatsInput,
      scope: "nutrition:read",
      access: "read",
    },
    async (input: z.infer<typeof NutritionStatsInput>) => {
      const { from, to } = resolvePeriod(input.from, input.to);
      const stats = await fitailyGet<NutritionStats>(accessToken, "/nutrition/stats", {
        startDate: from,
        endDate: endOfDay(to),
      });
      return jsonResult({
        from,
        to,
        totals: stats?.totals ?? null,
        average_per_day: perDay(stats?.totals, dayCount(from, to)),
        by_meal_type: stats?.byMealType ?? null,
        entry_count: stats?.entryCount ?? null,
      });
    },
  );

  registerTool(
    "get_activity_stats",
    {
      title: "Activity statistics",
      description:
        "Activity and strength workout aggregates over a period: duration in minutes, calories burned, distance in km, daily averages and a per-type breakdown. Defaults to the last 30 days.",
      inputSchema: ActivityStatsInput,
      scope: "training:read",
      access: "read",
    },
    async (input: z.infer<typeof ActivityStatsInput>) => {
      const { from, to } = resolvePeriod(input.from, input.to);
      const [stats, workouts] = await Promise.all([
        fitailyGet<ActivityStats>(accessToken, "/activity/stats", { startDate: from, endDate: endOfDay(to) }),
        fitailyGet<unknown>(accessToken, "/workouts"),
      ]);
      const { totals, byType } = withStrength(stats, workoutsBetween(workouts, from, to));
      return jsonResult({
        from,
        to,
        totals,
        by_type: byType,
        average_per_day: totals ? perDay(totals, dayCount(from, to)) : null,
      });
    },
  );

  registerTool(
    "get_measurement_stats",
    {
      title: "Measurement statistics",
      description:
        "Body measurement aggregates over a period: min/max/average/first/latest for weight, body fat, muscle mass and BMI. Defaults to the last 30 days.",
      inputSchema: MeasurementStatsInput,
      scope: "progress:read",
      access: "read",
    },
    async (input: z.infer<typeof MeasurementStatsInput>) => {
      const { from, to } = resolvePeriod(input.from, input.to);
      const unitsPromise = getUserUnits(accessToken);
      const stats = await fitailyGet<MeasurementStats>(accessToken, "/measurements/stats", {
        startDate: from,
        endDate: endOfDay(to),
      });
      const units = await unitsPromise;
      const imperial = isImperial(units);
      const weightStats = stats?.weight as
        | {
            min?: number | null;
            max?: number | null;
            avg?: number | null;
            latest?: number | null;
            first?: number | null;
          }
        | undefined;
      return jsonResult({
        from,
        to,
        units,
        count: stats?.count ?? null,
        weight_kg: weightStats
          ? {
              min: weightStats.min ?? null,
              max: weightStats.max ?? null,
              avg: weightStats.avg ?? null,
              latest: weightStats.latest ?? null,
              first: weightStats.first ?? null,
            }
          : null,
        weight_lbs: imperial ? convertWeightStats(weightStats, true) : null,
        body_fat_pct: stats?.bodyFat ?? null,
        muscle_kg: stats?.muscleMass ?? null,
        bmi: stats?.bmi ?? null,
      });
    },
  );

  registerTool(
    "get_goal_progress",
    {
      title: "Goal progress",
      description:
        "Progress of every active goal (weight, workouts, custom): current vs target, percent complete and whether it is on track. Nutrition goals are excluded — use get_nutrition_goals.",
      inputSchema: EmptyInput,
      scope: "progress:read",
      access: "read",
    },
    async () => {
      const unitsPromise = getUserUnits(accessToken);
      const [progressRes, goalsRes] = await Promise.all([
        fitailyGet<GoalProgress[] | { goals?: GoalProgress[] }>(accessToken, "/goals/progress"),
        fitailyGet<Goal[] | { goals?: Goal[] }>(accessToken, "/goals"),
      ]);
      const progressList = listOf<GoalProgress>(progressRes, "goals");
      const goalList = listOf<Goal>(goalsRes, "goals", "items", "entries");
      const byId = new Map(goalList.map((g) => [String(g.id), g]));
      const units = await unitsPromise;
      const imperial = isImperial(units);

      const goals = progressList.map((p) => {
        const goal = byId.get(String(p.goalId)) ?? {};
        return {
          id: p.goalId ?? null,
          type: goal.type ?? null,
          name: goal.name ?? null,
          current: imperial ? convertWeight(goal.currentValue, true) : round(goal.currentValue, 2),
          target: imperial ? convertWeight(goal.targetValue, true) : round(goal.targetValue, 2),
          unit: goal.unit ?? null,
          remaining: imperial ? convertWeight(p.remaining, true) : round(p.remaining, 2),
          percent: round(p.percentComplete, 1),
          on_track: p.isOnTrack ?? null,
          days_remaining: p.daysRemaining ?? null,
          target_date: goal.targetDate ?? null,
        };
      });

      return jsonResult({ count: goals.length, units, goals });
    },
  );

  registerTool(
    "query_nutrition_history",
    {
      title: "Nutrition history aggregated by product",
      description:
        "Meals aggregated by product over a period: how many times it was eaten and the average calories/macros per occurrence. Answers 'what do I eat most often' without listing every entry.",
      inputSchema: NutritionHistoryInput,
      scope: "nutrition:read",
      access: "read",
    },
    async (input: z.infer<typeof NutritionHistoryInput>) => {
      const res = await fitailyGet<NutritionHistoryRow[] | { items?: NutritionHistoryRow[] }>(
        accessToken,
        "/stats/nutrition-history",
        {
          startDate: input.from,
          endDate: input.to && endOfDay(input.to),
          mealType: input.mealType,
        },
      );
      const rows = listOf<NutritionHistoryRow>(res, "items");
      const limit = input.limit ?? 20;
      return jsonResult({
        from: input.from,
        to: input.to,
        meal_type: input.mealType ?? null,
        products: rows.slice(0, limit).map((row) => ({
          food: row.foodName ?? null,
          barcode: row.productBarcode ?? null,
          times: row.occurrences ?? 0,
          avg_kcal: round(row.avgCalories, 0),
          avg_protein_g: round(row.avgProtein, 1),
          avg_carbs_g: round(row.avgCarbs, 1),
          avg_fat_g: round(row.avgFat, 1),
        })),
      });
    },
  );

  registerTool(
    "get_metric_trend",
    {
      title: "Metric trend",
      description:
        'Daily series for one metric. Two modes: (1) category+metric — measurements (weight/bodyFat/bmi/muscleMass), nutrition (calories/protein/carbs/fat), workouts (duration/burnedCalories) or hydration (amount); returns points, delta and start/end values, ideal for a trend summary or a chart (needs progress:read). (2) metricId — an analytics metric id from get_available_metrics (e.g. "nutrition.calories", "body.weight"); returns the series with period/freshness metadata (needs analytics:read). To compare two periods, call twice with different from/to.',
      inputSchema: MetricTrendInput,
      scope: null,
      access: "read",
    },
    async (input: z.infer<typeof MetricTrendInput>) => {
      if (input.metricId) {
        requireScope(auth, "analytics:read");
        const { from, to } = resolvePeriod(input.from, input.to);
        const data = await fitailyGet(accessToken, "/analytics/metric-trend", { metric: input.metricId, from, to });
        return jsonResult(data);
      }
      requireScope(auth, "progress:read");
      const { from, to } = resolvePeriod(input.from, input.to);
      const unitsPromise = getUserUnits(accessToken);
      const trend = await fitailyGet<MetricTrend>(accessToken, "/stats/metric-trend", {
        category: input.category ?? "measurement",
        metric: input.metric,
        startDate: from,
        endDate: endOfDay(to),
      });
      const units = await unitsPromise;
      const imperial = isImperial(units);
      const isWeightTrend =
        (input.category ?? "measurement") === "measurement" && (input.metric ?? "").toLowerCase() === "weight";
      const points = Array.isArray(trend?.points) ? trend.points : [];
      return jsonResult({
        category: trend?.category ?? input.category ?? "measurement",
        metric: trend?.metric ?? input.metric ?? null,
        unit: imperial && isWeightTrend ? "lbs" : (trend?.unit ?? null),
        points:
          imperial && isWeightTrend
            ? points.map((p) => ({ date: p.date, value: convertWeight(p.value, true) }))
            : points,
        delta: imperial && isWeightTrend ? convertWeight(round(trend?.delta, 1), true) : round(trend?.delta, 1),
        startValue:
          imperial && isWeightTrend ? convertWeight(round(trend?.startValue, 2), true) : round(trend?.startValue, 2),
        endValue:
          imperial && isWeightTrend ? convertWeight(round(trend?.endValue, 2), true) : round(trend?.endValue, 2),
      });
    },
  );

  registerTool(
    "get_forecast",
    {
      title: "Progress forecast",
      description:
        "TimesFM time-series forecast for one metric (weight, lean mass, body fat, muscle, activity, food macros). Returns daily points with confidence bands. Needs enough history (metric-specific minimum) and is limited to 60 requests/minute; results are cached for 6h. Use it only when the user asks about the future (e.g. 'when will I reach my target weight'), not for current values.",
      inputSchema: ForecastInput,
      scope: "progress:read",
      access: "read",
    },
    async (input: z.infer<typeof ForecastInput>) => {
      const unitsPromise = getUserUnits(accessToken);
      const res = await fitailySend<Forecast>(accessToken, "POST", "/predictions/forecast", {
        metric: input.metric,
        predictionDays: input.predictionDays ?? 14,
      });
      const forecast = res?.forecast ?? [];
      const units = await unitsPromise;
      const imperial = isImperial(units);
      const weightMetrics = new Set(["weight", "bodyFat", "muscleMass", "waterMass", "boneMass"]);
      const isWeightMetric = weightMetrics.has(input.metric);
      return jsonResult({
        metric: res?.metric ?? input.metric,
        unit: imperial && isWeightMetric ? "lbs" : (res?.unit ?? null),
        engine: res?.engineType ?? null,
        forecast: forecast.map((p) => ({
          date: p.date ?? null,
          value: imperial && isWeightMetric ? convertWeight(round(p.value, 2), true) : round(p.value, 2),
          lower:
            imperial && isWeightMetric ? convertWeight(round(p.confidenceLower, 2), true) : round(p.confidenceLower, 2),
          upper:
            imperial && isWeightMetric ? convertWeight(round(p.confidenceUpper, 2), true) : round(p.confidenceUpper, 2),
        })),
      });
    },
  );
}
