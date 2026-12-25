import type { McpServer } from "@modelcontextprotocol/server";
import { createRegisterTool } from "./define-tool.js";
import { z } from "zod";
import { fitailyGet, fitailySend } from "../api/fitaily-client.js";
import {
  listOf,
  type CreatedEntity,
  type FridgeItem,
  type KitchenResult,
  type ShoppingItem,
  type ShoppingList,
} from "../api/types.js";
import type { McpAuth } from "../auth/verify.js";
import {
  AddFridgeItemInput,
  DeleteFridgeItemInput,
  AddShoppingItemInput,
  UpdateShoppingItemInput,
  UpdateFridgeItemInput,
  UndoKitchenInput,
  MatchKitchenInput,
  CookedInput,
  WeekListInput,
  AutoDeductInput,
  EmptyInput,
} from "../schemas/common.js";
import { jsonResult } from "../utils/result.js";
import { today } from "../utils/dates.js";

/** Fridge inventory + shopping list — the "what can I cook / what to buy" loop. */
export function registerPantryTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  const registerTool = createRegisterTool(server, { auth, accessToken });
  registerTool(
    "get_fridge",
    {
      title: "Fridge contents",
      description:
        "Everything at home (fridge, pantry, freezer): name, quantity, expiry date, running-low marks and (when known) macros. Quantities are estimates; needs_check means ask before trusting one. Use it before suggesting meals from what they already own.",
      inputSchema: EmptyInput,
      scope: "nutrition:read",
      access: "read",
    },
    async () => {
      const res = await fitailyGet<unknown>(accessToken, "/fridge");
      const items = listOf<FridgeItem>(res, "items");
      return jsonResult({
        count: items.length,
        items: items.map((i) => ({
          id: i.id ?? null,
          name: i.name ?? null,
          quantity: i.quantity ?? null,
          category: i.category ?? null,
          expires: i.expiryDate ?? null,
          kcal: i.calories ?? null,
          protein_g: i.protein ?? null,
          carbs_g: i.carbs ?? null,
          fat_g: i.fat ?? null,
          place: i.place ?? null,
          level: i.level ?? null,
          staple: i.staple || undefined,
          min_amount: i.minAmount ?? undefined,
          cooked_dish: i.recipeId ? true : undefined,
          needs_check: i.needsCheck || undefined,
        })),
      });
    },
  );

  registerTool(
    "add_fridge_item",
    {
      title: "Add a fridge item",
      description:
        "WRITE: add an item to the fridge. An explicit request to add it is consent — call it without asking again; otherwise show the item and wait for agreement. Category is a short label such as dairy, produce, meat, pantry.",
      inputSchema: AddFridgeItemInput,
      scope: "nutrition:write",
      access: "write",
    },
    async (input: z.infer<typeof AddFridgeItemInput>) => {
      const created = await fitailySend<CreatedEntity>(accessToken, "POST", "/fridge", {
        name: input.name,
        quantity: input.quantity,
        category: input.category,
        expiryDate: input.expiryDate,
        calories: input.calories,
        protein: input.protein,
        carbs: input.carbs,
        fat: input.fat,
        place: input.place,
        level: input.level,
        staple: input.staple,
        minAmount: input.minAmount,
      });
      return jsonResult({
        id: created.id ?? null,
        name: input.name,
        quantity: input.quantity,
      });
    },
  );

  registerTool(
    "delete_fridge_item",
    {
      title: "Remove a fridge item",
      description: "WRITE: remove an item from the fridge by id. Confirm with the user first.",
      inputSchema: DeleteFridgeItemInput,
      scope: "nutrition:write",
      access: "destructive",
    },
    async (input) => {
      await fitailySend(accessToken, "DELETE", `/fridge/${input.id}`);
      return jsonResult({ deleted: input.id });
    },
  );

  registerTool(
    "get_shopping_list",
    {
      title: "Shopping list",
      description: "The current shopping list with item names, quantities, categories and completion state.",
      inputSchema: EmptyInput,
      scope: "nutrition:read",
      access: "read",
    },
    async () => {
      const res = await fitailyGet<unknown>(accessToken, "/shopping-list");
      const items = listOf<ShoppingItem>(res, "items");
      return jsonResult({
        list_id: (res as ShoppingList)?.id ?? null,
        name: (res as ShoppingList)?.name ?? null,
        items: items.map((i) => ({
          id: i.id ?? null,
          name: i.name ?? null,
          quantity: i.quantity ?? null,
          category: i.category ?? null,
          completed: i.isCompleted ?? false,
        })),
      });
    },
  );

  registerTool(
    "add_shopping_item",
    {
      title: "Add a shopping item",
      description:
        "WRITE: add one item to the shopping list (creates the list when missing). An explicit request to add it is consent — call it without asking again; otherwise show the item and wait for agreement.",
      inputSchema: AddShoppingItemInput,
      scope: "nutrition:write",
      access: "write",
    },
    async (input: z.infer<typeof AddShoppingItemInput>) => {
      const created = await fitailySend<CreatedEntity>(accessToken, "POST", "/shopping-list/items", {
        name: input.name,
        quantity: input.quantity,
        category: input.category,
      });
      return jsonResult({ id: created.id ?? null, name: input.name });
    },
  );

  registerTool(
    "update_shopping_item",
    {
      title: "Update a shopping item",
      description:
        "WRITE: tick an item off (isCompleted=true, which also puts it in the home kitchen; false takes it back) or edit its name/quantity. Saying they bought it is consent; confirm other edits first.",
      inputSchema: UpdateShoppingItemInput,
      scope: "nutrition:write",
      access: "destructive",
      idempotent: true,
    },
    async (input: z.infer<typeof UpdateShoppingItemInput>) => {
      const { id, isCompleted, ...patch } = input;
      const path = `/shopping-list/items/${id}`;
      // Edit first, so the kitchen receives the new quantity.
      if (Object.values(patch).some((value) => value !== undefined)) {
        await fitailySend(accessToken, "PUT", path, patch);
      }
      let stocked: FridgeItem | null | undefined;
      if (isCompleted !== undefined) {
        const res = await fitailySend<{ stockItem?: FridgeItem | null }>(
          accessToken,
          isCompleted ? "POST" : "DELETE",
          `${path}/purchase`,
        );
        stocked = res?.stockItem;
      }
      return jsonResult({
        id,
        completed: isCompleted ?? null,
        now_at_home: stocked ? { id: stocked.id, name: stocked.name, quantity: stocked.quantity } : undefined,
      });
    },
  );

  registerTool(
    "update_fridge_item",
    {
      title: "Update a kitchen item",
      description:
        'WRITE: correct what is at home: quantity, "almost out" (level=low), "none left" (level=out), place, expiry date, staple. The user telling you so is consent.',
      inputSchema: UpdateFridgeItemInput,
      scope: "nutrition:write",
      access: "destructive",
      idempotent: true,
    },
    async (input: z.infer<typeof UpdateFridgeItemInput>) => {
      const { id, ...patch } = input;
      const updated = await fitailySend<FridgeItem>(accessToken, "PUT", `/fridge/${id}`, patch);
      return jsonResult({
        id,
        name: updated.name ?? null,
        quantity: updated.quantity ?? null,
        level: updated.level ?? null,
      });
    },
  );

  registerTool(
    "waste_fridge_item",
    {
      title: "Food thrown away",
      description:
        "WRITE: record that an item was thrown away. It leaves the kitchen and counts in the waste summary. Undo with undo_kitchen_use and the returned groupId.",
      inputSchema: DeleteFridgeItemInput,
      scope: "nutrition:write",
      access: "destructive",
    },
    async (input) => {
      const res = await fitailySend<{ groupId?: string }>(accessToken, "POST", `/fridge/${input.id}/waste`);
      return jsonResult({ wasted: input.id, groupId: res?.groupId ?? null });
    },
  );

  registerTool(
    "get_kitchen_suggestions",
    {
      title: "Running low",
      description:
        "Staples that are out, running low or about to run out, plus how much food was thrown away in the last 30 days. Offer to add them with add_shopping_item.",
      inputSchema: EmptyInput,
      scope: "nutrition:read",
      access: "read",
    },
    async () => {
      const [suggestions, waste] = await Promise.all([
        fitailyGet<unknown>(accessToken, "/kitchen/suggestions", { date: today() }),
        fitailyGet<{ count?: number }>(accessToken, "/kitchen/waste"),
      ]);
      return jsonResult({ suggestions, wasted_last_30_days: waste?.count ?? 0 });
    },
  );

  registerTool(
    "get_cook_ideas",
    {
      title: "What to cook",
      description: "The user's recipes that use what is at home, what expires soon first, with what is missing.",
      inputSchema: EmptyInput,
      scope: "nutrition:read",
      access: "read",
    },
    async () => jsonResult({ ideas: await fitailyGet<unknown>(accessToken, "/kitchen/recipes") }),
  );

  registerTool(
    "mark_recipe_cooked",
    {
      title: "Cooked ahead",
      description:
        "WRITE: the user cooked a recipe for several meals. Its ingredients leave the kitchen and the dish appears there with its servings; eating it later takes servings from the dish. Not needed for a meal eaten at once.",
      inputSchema: CookedInput,
      scope: "nutrition:write",
      access: "write",
    },
    async (input: z.infer<typeof CookedInput>) => {
      const res = await fitailySend<KitchenResult & { groupId?: string }>(
        accessToken,
        "POST",
        "/kitchen/cooked",
        input,
      );
      return jsonResult({ groupId: res.groupId ?? null, used: res.used ?? [], ask: res.ask ?? [] });
    },
  );

  registerTool(
    "get_week_shopping_list",
    {
      title: "What to buy for the week",
      description:
        "What the diet plan and meal routines need for the coming days and is not at home. Nothing is added: show it, then add the agreed items with add_shopping_item.",
      inputSchema: WeekListInput,
      scope: "nutrition:read",
      access: "read",
    },
    async (input: z.infer<typeof WeekListInput>) => {
      const items = await fitailySend<unknown>(accessToken, "POST", "/kitchen/week-list", {
        from: input.from || today(),
        days: input.days ?? 7,
        pieceWord: input.pieceWord,
      });
      return jsonResult({ items });
    },
  );

  registerTool(
    "undo_kitchen_use",
    {
      title: "Undo a kitchen change",
      description:
        "WRITE: give back what logged meals took from the kitchen (mealIds), or reverse cooking or throwing away (groupId). The diary stays as it is.",
      inputSchema: UndoKitchenInput,
      scope: "nutrition:write",
      access: "destructive",
    },
    async (input: z.infer<typeof UndoKitchenInput>) => {
      for (const mealId of input.mealIds ?? []) {
        await fitailySend(accessToken, "DELETE", `/kitchen/entries/${mealId}`);
      }
      if (input.groupId) await fitailySend(accessToken, "DELETE", `/kitchen/groups/${input.groupId}`);
      return jsonResult({ undone: true });
    },
  );

  registerTool(
    "match_kitchen_product",
    {
      title: "Say which product it was",
      description:
        "WRITE: remember which kitchen item a food comes from (answers kitchen.ask after logging). The choice is used from then on. itemId null = never take this food from the kitchen.",
      inputSchema: MatchKitchenInput,
      scope: "nutrition:write",
      access: "write",
    },
    async (input: z.infer<typeof MatchKitchenInput>) => {
      const kitchen = await fitailySend<KitchenResult>(accessToken, "POST", "/kitchen/matches", {
        foodName: input.foodName,
        productBarcode: input.productBarcode,
        itemId: input.itemId,
        nutritionId: input.mealId,
      });
      return jsonResult({ kitchen });
    },
  );

  registerTool(
    "set_kitchen_auto_deduct",
    {
      title: "Automatic kitchen updates",
      description: "WRITE: turn taking logged food out of the kitchen on or off. Only when the user asks.",
      inputSchema: AutoDeductInput,
      scope: "nutrition:write",
      access: "destructive",
      idempotent: true,
    },
    async (input: z.infer<typeof AutoDeductInput>) => {
      await fitailySend(accessToken, "PUT", "/kitchen/settings", { autoDeduct: input.autoDeduct });
      return jsonResult({ autoDeduct: input.autoDeduct });
    },
  );
}
