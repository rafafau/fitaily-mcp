import type { McpServer } from "@modelcontextprotocol/server";
import { createRegisterTool } from "./define-tool.js";
import { z } from "zod";
import { fitailyGet, fitailySend } from "../api/fitaily-client.js";
import { listOf, type CreatedEntity, type FridgeItem, type ShoppingItem, type ShoppingList } from "../api/types.js";
import type { McpAuth } from "../auth/verify.js";
import {
  AddFridgeItemInput,
  DeleteFridgeItemInput,
  AddShoppingItemInput,
  UpdateShoppingItemInput,
  EmptyInput,
} from "../schemas/common.js";
import { jsonResult } from "../utils/result.js";

/** Fridge inventory + shopping list — the "what can I cook / what to buy" loop. */
export function registerPantryTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  const registerTool = createRegisterTool(server, { auth, accessToken });
  registerTool(
    "get_fridge",
    {
      title: "Fridge contents",
      description:
        "Everything in the user's fridge: name, quantity, category, expiry date and (when known) per-unit macros. Use it before suggesting meals from what they already own.",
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
      description: "WRITE: tick an item off (isCompleted=true) or edit its name/quantity. Confirm with the user first.",
      inputSchema: UpdateShoppingItemInput,
      scope: "nutrition:write",
      access: "destructive",
      idempotent: true,
    },
    async (input: z.infer<typeof UpdateShoppingItemInput>) => {
      const { id, ...patch } = input;
      const updated = await fitailySend<CreatedEntity>(accessToken, "PUT", `/shopping-list/items/${id}`, patch);
      return jsonResult({
        id: updated.id ?? id,
        completed: patch.isCompleted ?? null,
      });
    },
  );
}
