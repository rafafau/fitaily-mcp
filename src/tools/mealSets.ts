import { randomUUID } from "crypto";
import type { McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { createRegisterTool } from "./define-tool.js";
import { trimMeal, type MealEntry } from "./nutrition.js";
import { fitailyGet, fitailySend, FitailyApiError } from "../api/fitaily-client.js";
import { listOf, type KitchenResult } from "../api/types.js";
import type { McpAuth } from "../auth/verify.js";
import {
  CreateMealRoutineInput,
  CreateMealSetInput,
  EmptyInput,
  LogMealSetInput,
  MealRoutineIdInput,
  MealSetIdInput,
  UpdateMealRoutineInput,
  UpdateMealSetInput,
} from "../schemas/common.js";
import { atNoon, today } from "../utils/dates.js";
import { jsonResult } from "../utils/result.js";

interface MealSet {
  id: string;
  name: string;
  items: unknown[];
}

interface MealRoutine {
  id: string;
  mealSetId?: string | null;
  item?: { name?: string } | null;
  mealType: string;
  weekdays: number[];
  paused?: boolean;
  mealSet?: MealSet | null;
}

interface LoggedEntries {
  kitchen?: KitchenResult;
  entries?: MealEntry[];
}

function trimRoutine(r: MealRoutine): object {
  return {
    id: r.id,
    setId: r.mealSetId ?? undefined,
    title: r.mealSet?.name ?? r.item?.name,
    item: r.item ?? undefined,
    meal: r.mealType,
    weekdays: r.weekdays,
    paused: r.paused ?? false,
  };
}

/** The API skips changes for ids it does not know, which would log the default amounts instead. */
async function requireKnownItems(accessToken: string, setId: string, changes: { itemId: string }[]): Promise<void> {
  const sets = listOf<MealSet>(await fitailyGet<unknown>(accessToken, "/meal-sets", {}), "sets", "items");
  const set = sets.find((s) => s.id === setId);
  if (!set) return; // the log call answers 404 itself
  const ids = new Set((set.items as { id?: string }[]).map((item) => item.id));
  const unknown = changes.find((change) => !ids.has(change.itemId));
  if (unknown) {
    throw new FitailyApiError(400, `No product "${unknown.itemId}" in this set. Take item ids from get_meal_sets.`);
  }
}

/** Meal sets and weekday routines (/api/meal-sets, /api/meal-routines). */
export function registerMealSetTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  const registerTool = createRegisterTool(server, { auth, accessToken });

  registerTool(
    "get_meal_sets",
    {
      title: "Meal sets and routines",
      description:
        "The user's meal sets (named groups of products with default amounts, e.g. scrambled eggs = eggs + butter + chives) and weekday routines. Check here first when the user names a dish they eat often. Item macros are per 100 g/ml, or per serving.",
      inputSchema: EmptyInput,
      scope: "nutrition:read",
      access: "read",
    },
    async () => {
      const [sets, routines] = await Promise.all([
        fitailyGet<unknown>(accessToken, "/meal-sets", {}),
        fitailyGet<unknown>(accessToken, "/meal-routines", {}),
      ]);
      return jsonResult({
        sets: listOf<MealSet>(sets, "sets", "items").map((s) => ({ id: s.id, name: s.name, items: s.items })),
        routines: listOf<MealRoutine>(routines, "routines", "items").map(trimRoutine),
      });
    },
  );

  registerTool(
    "log_meal_set",
    {
      title: "Log a meal set",
      description:
        'WRITE: add a saved set to the diary, one entry per product. Take setId and item ids from get_meal_sets. Use changes for a one-off difference ("scrambled eggs with 4 eggs" sets the egg amount to 4; "without butter" skips it). An explicit request to log it is consent. It also takes the products from the home kitchen: if the result has kitchen.used, say what left and offer undo_kitchen_use; if kitchen.ask, ask which candidate it was and call match_kitchen_product. clientRequestId: generate once per user request and reuse it if you retry, so a retry never duplicates the set.',
      inputSchema: LogMealSetInput,
      scope: "nutrition:write",
      access: "write",
    },
    async (input: z.infer<typeof LogMealSetInput>) => {
      if (input.changes?.length) await requireKnownItems(accessToken, input.setId, input.changes);
      const res = await fitailySend<LoggedEntries>(accessToken, "POST", `/meal-sets/${input.setId}/log`, {
        mealType: input.mealType,
        date: atNoon(input.date),
        changes: input.changes?.map(({ itemId, amount, skip }) => ({ id: itemId, amount, skip })),
        clientRequestId: input.clientRequestId || randomUUID(),
        useKitchen: input.useKitchen ?? true,
      });
      return jsonResult({ meals: (res.entries ?? []).map(trimMeal), kitchen: res.kitchen });
    },
  );

  registerTool(
    "create_meal_set",
    {
      title: "Create a meal set",
      description:
        "WRITE: save products the user often eats together as a set (not a recipe: no steps or servings). Take macros from search_foods, or from the diary entries the user refers to; never invent catalog data.",
      inputSchema: CreateMealSetInput,
      scope: "nutrition:write",
      access: "write",
    },
    async (input: z.infer<typeof CreateMealSetInput>) => {
      const set = await fitailySend<MealSet>(accessToken, "POST", "/meal-sets", input);
      return jsonResult({ set: { id: set.id, name: set.name, items: set.items } });
    },
  );

  registerTool(
    "update_meal_set",
    {
      title: "Update a meal set",
      description:
        "WRITE: permanently change a saved set's name or products. Confirm with the user first. For a one-off change use log_meal_set instead.",
      inputSchema: UpdateMealSetInput,
      scope: "nutrition:write",
      access: "destructive",
    },
    async (input: z.infer<typeof UpdateMealSetInput>) => {
      const { id, ...patch } = input;
      const set = await fitailySend<MealSet>(accessToken, "PUT", `/meal-sets/${id}`, patch);
      return jsonResult({ set: { id: set.id, name: set.name, items: set.items } });
    },
  );

  registerTool(
    "delete_meal_set",
    {
      title: "Delete a meal set",
      description:
        "WRITE: delete a saved set for good, together with the routines that use it. Diary entries already added stay. Confirm with the user first.",
      inputSchema: MealSetIdInput,
      scope: "nutrition:write",
      access: "destructive",
    },
    async (input: z.infer<typeof MealSetIdInput>) => {
      await fitailySend(accessToken, "DELETE", `/meal-sets/${input.id}`);
      return jsonResult({ deleted: input.id });
    },
  );

  registerTool(
    "create_meal_routine",
    {
      title: "Create a meal routine",
      description:
        "WRITE: add a set (setId) or one product (item) to a meal automatically on chosen weekdays. Deleting an added diary entry skips that day only.",
      inputSchema: CreateMealRoutineInput,
      scope: "nutrition:write",
      access: "write",
    },
    async (input: z.infer<typeof CreateMealRoutineInput>) => {
      const addToday = input.addToday ?? true;
      const routine = await fitailySend<MealRoutine>(accessToken, "POST", "/meal-routines", {
        mealSetId: input.setId,
        item: input.item,
        mealType: input.mealType,
        weekdays: input.weekdays,
        skipDate: addToday ? undefined : today(),
      });
      const added = addToday
        ? await fitailySend<LoggedEntries>(accessToken, "POST", "/meal-routines/apply", {
            date: today(),
            useKitchen: true,
          })
        : undefined;
      return jsonResult({
        routine: trimRoutine(routine),
        added_today: (added?.entries ?? []).map(trimMeal),
        kitchen: added?.kitchen,
      });
    },
  );

  registerTool(
    "update_meal_routine",
    {
      title: "Update a meal routine",
      description:
        "WRITE: change a routine's meal, weekdays or product, or pause and resume it (paused). Confirm with the user first.",
      inputSchema: UpdateMealRoutineInput,
      scope: "nutrition:write",
      access: "destructive",
    },
    async (input: z.infer<typeof UpdateMealRoutineInput>) => {
      const { id, ...patch } = input;
      const routine = await fitailySend<MealRoutine>(accessToken, "PUT", `/meal-routines/${id}`, patch);
      return jsonResult({ routine: trimRoutine(routine) });
    },
  );

  registerTool(
    "delete_meal_routine",
    {
      title: "Delete a meal routine",
      description: "WRITE: stop a routine for good. Diary entries already added stay. Confirm with the user first.",
      inputSchema: MealRoutineIdInput,
      scope: "nutrition:write",
      access: "destructive",
    },
    async (input: z.infer<typeof MealRoutineIdInput>) => {
      await fitailySend(accessToken, "DELETE", `/meal-routines/${input.id}`);
      return jsonResult({ deleted: input.id });
    },
  );
}
