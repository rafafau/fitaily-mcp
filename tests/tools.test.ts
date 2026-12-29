import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { sign } from "jsonwebtoken";
import { McpServer } from "@modelcontextprotocol/server";
import { verifyMcpToken } from "../src/auth/verify.js";
import { registerNutritionTools } from "../src/tools/nutrition.js";
import { registerFoodTools } from "../src/tools/foods.js";
import { registerWaterTools } from "../src/tools/water.js";
import { registerTrainingTools } from "../src/tools/training.js";
import { registerProgressTools } from "../src/tools/progress.js";
import { registerRecipeTools } from "../src/tools/recipes.js";
import { registerDietPlanTools } from "../src/tools/dietPlans.js";
import { registerProfileTools } from "../src/tools/profile.js";
import { registerStatsTools } from "../src/tools/stats.js";
import { registerStrengthStatsTools } from "../src/tools/strengthStats.js";
import { registerPantryTools } from "../src/tools/pantry.js";
import { registerExerciseTools } from "../src/tools/exercises.js";
import { registerProductTools } from "../src/tools/products.js";
import { registerAnalyticsTools } from "../src/tools/analytics.js";
import { registerDashboardTools } from "../src/tools/dashboards.js";
import { registerAgentMemoryTools } from "../src/tools/agent-memory.js";
import { registerMealSetTools } from "../src/tools/mealSets.js";
import { STARTER_PROMPTS } from "../src/prompts/starters.js";

const SECRET = "test-secret";
const RESOURCE = "https://mcp.fitaily.com/mcp";

function authHeader(scopes: string): string {
  const t = sign({ userId: "u1", scope: scopes, aud: RESOURCE }, SECRET, {
    expiresIn: "15m",
    algorithm: "HS256",
  } as any);
  return `Bearer ${t}`;
}

type Handler = (input: any) => Promise<any>;
const handlers = new Map<string, Handler>();
type ToolDefinition = {
  title?: string;
  inputSchema?: {
    safeParse: (input: unknown) => { success: boolean };
  };
  annotations?: {
    readOnlyHint?: unknown;
    destructiveHint?: unknown;
    openWorldHint?: unknown;
  };
};
const definitions = new Map<string, ToolDefinition>();

class FakeServer {
  registerTool(name: string, def: unknown, handler: Handler): void {
    definitions.set(name, def as ToolDefinition);
    handlers.set(name, handler);
  }
}

function wire(
  scopes = "nutrition:read nutrition:write training:read training:write progress:read progress:write analytics:read dashboards:read dashboards:write agent:read agent:write",
): void {
  handlers.clear();
  definitions.clear();
  const auth = verifyMcpToken(authHeader(scopes));
  const srv = new FakeServer() as unknown as McpServer;
  registerNutritionTools(srv, auth, "tok");
  registerFoodTools(srv, auth, "tok");
  registerWaterTools(srv, auth, "tok");
  registerTrainingTools(srv, auth, "tok");
  registerProgressTools(srv, auth, "tok");
  registerRecipeTools(srv, auth, "tok");
  registerDietPlanTools(srv, auth, "tok");
  registerProfileTools(srv, auth, "tok");
  registerStatsTools(srv, auth, "tok");
  registerStrengthStatsTools(srv, auth, "tok");
  registerPantryTools(srv, auth, "tok");
  registerExerciseTools(srv, auth, "tok");
  registerProductTools(srv, auth, "tok");
  registerAnalyticsTools(srv, auth, "tok");
  registerDashboardTools(srv, auth, "tok");
  registerAgentMemoryTools(srv, auth, "tok");
  registerMealSetTools(srv, auth, "tok");
}

describe("tool and starter prompt metadata", () => {
  it("gives all tools a title and explicit behavior annotations", () => {
    wire();
    expect(definitions.size).toBe(101);
    for (const [name, definition] of definitions) {
      expect(definition.title?.trim(), name).toBeTruthy();
      expect(definition.annotations, name).toBeDefined();
      expect(typeof definition.annotations?.readOnlyHint, name).toBe("boolean");
      expect(typeof definition.annotations?.destructiveHint, name).toBe("boolean");
      expect(typeof definition.annotations?.openWorldHint, name).toBe("boolean");
    }
    const openWorld = [...definitions]
      .filter(([, definition]) => definition.annotations?.openWorldHint === true)
      .map(([name]) => name)
      .sort();
    expect(openWorld).toEqual(["create_recipe", "estimate_meal", "rate_recipe", "update_recipe"]);
    const destructiveWrites = [...definitions]
      .filter(
        ([, definition]) =>
          definition.annotations?.readOnlyHint === false && definition.annotations?.destructiveHint === true,
      )
      .map(([name]) => name)
      .sort();
    expect(destructiveWrites).toEqual(
      expect.arrayContaining([
        "update_nutrition_goals",
        "update_meal",
        "update_workout_plan",
        "update_goal",
        "rate_recipe",
        "update_recipe",
        "update_shopping_item",
        "update_my_product",
        "update_dashboard",
        "save_agent_memory",
        "set_exercise_media",
        "upload_exercise_media",
        "update_meal_set",
        "update_meal_routine",
        "delete_meal_routine",
        "delete_meal_set",
      ]),
    );
  });

  it("requires dashboard idempotency and optimistic concurrency inputs", () => {
    wire();
    const createSchema = definitions.get("create_dashboard")?.inputSchema;
    const updateSchema = definitions.get("update_dashboard")?.inputSchema;
    expect(createSchema).toBeDefined();
    expect(updateSchema).toBeDefined();

    expect(
      createSchema?.safeParse({
        name: "Fitness",
        config: {
          schemaVersion: 1,
          title: "Fitness",
          period: { type: "rolling", days: 30 },
          layout: { columns: 12 },
          widgets: [
            {
              id: "calories",
              type: "metric",
              title: "Calories",
              metric: "nutrition.calories",
              columns: 4,
            },
          ],
        },
      }).success,
    ).toBe(false);
    expect(updateSchema?.safeParse({ dashboardId: "dashboard-1" }).success).toBe(false);
    expect(
      updateSchema?.safeParse({
        dashboardId: "dashboard-1",
        expectedVersion: 2,
      }).success,
    ).toBe(true);
  });

  it("references only registered tools from its ten starter prompts", () => {
    wire();
    expect(STARTER_PROMPTS).toHaveLength(10);
    for (const prompt of STARTER_PROMPTS) {
      expect(prompt.title.trim(), prompt.name).not.toBe("");
      expect(prompt.description.trim(), prompt.name).not.toBe("");
      expect(prompt.text.toLowerCase(), prompt.name).toContain("reply in the user's language");
      for (const tool of prompt.tools) expect(definitions.has(tool), `${prompt.name}: ${tool}`).toBe(true);
    }
  });

  it("requires a summary and explicit yes in both write prompts", () => {
    for (const name of ["log_a_meal", "update_nutrition_goals"]) {
      const text = STARTER_PROMPTS.find((prompt) => prompt.name === name)?.text.toLowerCase() ?? "";
      expect(text, name).toContain("short summary");
      expect(text, name).toContain("explicit");
      expect(text, name).toContain("yes");
    }
  });
});

const calls: Array<{ url: string; method: string; body?: any }> = [];

function stubFetch(routes: Record<string, any>): void {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async (url: URL, init?: any) => {
      const u = String(url);
      calls.push({ url: u, method: init?.method || "GET", body: init?.body ? JSON.parse(init.body) : undefined });
      for (const [key, val] of Object.entries(routes)) {
        if (u.includes(key)) {
          const status = (val as any).__status || 200;
          return { ok: status < 300, status, json: async () => val };
        }
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }),
  );
}

beforeEach(() => {
  process.env.JWT_SECRET = SECRET;
  process.env.MCP_RESOURCE_URL = RESOURCE;
  process.env.FITAILY_API_URL = "http://api.test/api";
  calls.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

describe("get_today_nutrition with meals", () => {
  it("merges day-summary with the item list", async () => {
    wire();
    stubFetch({
      "/nutrition/day-summary": {
        date: "2026-10-16",
        consumed: { calories: 283 },
        goals: { calories: 1751 },
        remaining: { calories: 1468 },
      },
      "/nutrition?": {
        entries: [
          { id: "m1", mealType: "breakfast", foodName: "Jajka", calories: 283, protein: 21.8, carbs: 1, fat: 21.5 },
        ],
      },
    });
    const out = await handlers.get("get_today_nutrition")!({});
    const text = out.content[0].text;
    expect(text).toContain("Jajka");
    expect(text).toContain("1468");
  });
});

describe("get_meal_history", () => {
  it("bumps endDate by one day (backend range is half-open)", async () => {
    wire();
    stubFetch({ "/nutrition?": { entries: [] } });
    await handlers.get("get_meal_history")!({ from: "2026-10-16", to: "2026-10-16" });
    expect(calls[0].url).toContain("startDate=2026-10-16");
    expect(calls[0].url).toContain("endDate=2026-10-17");
  });
});

describe("meal writes", () => {
  it("add_meal POSTs with clientRequestId", async () => {
    wire();
    stubFetch({
      "/nutrition": { id: "n1", mealType: "snack", foodName: "Skyr", calories: 100, protein: 15, carbs: 5, fat: 1 },
    });
    const out = await handlers.get("add_meal")!({
      mealType: "snack",
      foodName: "Skyr",
      calories: 100,
      protein: 15,
      carbs: 5,
      fat: 1,
      clientRequestId: "req-1",
    });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].body.clientRequestId).toBe("req-1");
    // Logged food leaves the home kitchen unless said otherwise.
    expect(calls[0].body.useKitchen).toBe(true);
    expect(out.content[0].text).toContain("Skyr");
  });

  it("update/delete hit the entry URL", async () => {
    wire();
    stubFetch({ "/n9": { id: "n9", mealType: "dinner", foodName: "X", calories: 1, protein: 1, carbs: 1, fat: 1 } });
    await handlers.get("update_meal")!({ id: "n9", calories: 500 });
    await handlers.get("delete_meal")!({ id: "n9" });
    expect(calls[0].method).toBe("PUT");
    expect(calls[0].url).toContain("/nutrition/n9");
    expect(calls[1].method).toBe("DELETE");
  });

  it("write without scope throws 403", async () => {
    wire("nutrition:read");
    stubFetch({});
    await expect(
      handlers.get("add_meal")!({ mealType: "snack", foodName: "X", calories: 1, protein: 1, carbs: 1, fat: 1 }),
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe("foods", () => {
  it("search_foods trims to per-100g macros", async () => {
    wire();
    stubFetch({
      "/products": {
        products: [
          {
            id: "p1",
            name: "Twaróg",
            brand: "B",
            caloriesPer100: 120,
            proteinPer100: 18,
            carbsPer100: 4,
            fatPer100: 2,
          },
        ],
      },
    });
    const out = await handlers.get("search_foods")!({ query: "twaróg" });
    expect(out.content[0].text).toContain("Twaróg");
    expect(out.content[0].text).toContain("per_100g");
  });
});

describe("personal products", () => {
  it("lists only the current user's saved-product projection", async () => {
    wire();
    stubFetch({
      "/products/my-products": {
        data: [
          { id: "p1", name: "Oats", baseUnit: "g", caloriesPer100: 380, createdBy: { email: "private@example.com" } },
        ],
      },
    });
    const out = await handlers.get("get_my_products")!({ limit: 10 });
    expect(calls[0].url).toContain("/products/my-products?limit=10&offset=0");
    expect(out.content[0].text).toContain("Oats");
    expect(out.content[0].text).not.toContain("private@example.com");
  });

  it("creates a private catalog product with nutrition per 100", async () => {
    wire();
    stubFetch({ "/products": { id: "p2", name: "Oats", baseUnit: "g", caloriesPer100: 380 } });
    await handlers.get("create_my_product")!({
      name: "Oats",
      baseUnit: "g",
      caloriesPer100: 380,
      proteinPer100: 13,
      carbsPer100: 68,
      fatPer100: 7,
    });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].body.isPublic).toBeUndefined();
    expect(calls[0].body.proteinPer100).toBe(13);
  });

  it("shares a created product with the community only when shareWithCommunity is set", async () => {
    wire();
    stubFetch({
      "/products": {
        id: "p2b",
        name: "Oats",
        baseUnit: "g",
        caloriesPer100: 380,
        isPublic: true,
        approvalStatus: "PENDING",
      },
    });
    const out = await handlers.get("create_my_product")!({
      name: "Oats",
      baseUnit: "g",
      caloriesPer100: 380,
      proteinPer100: 13,
      carbsPer100: 68,
      fatPer100: 7,
      shareWithCommunity: true,
    });
    expect(calls[0].body.isPublic).toBe(true);
    expect(calls[0].body.shareWithCommunity).toBeUndefined();
    expect(out.content[0].text).toContain('"share_with_community":true');
  });

  it("updates only requested fields and preserves other product data", async () => {
    wire();
    stubFetch({
      "/products/p3": {
        id: "p3",
        name: "Oats",
        brand: "Mill",
        barcode: "1234",
        baseUnit: "g",
        caloriesPer100: 380,
        proteinPer100: 13,
        carbsPer100: 68,
        fatPer100: 7,
        fiberPer100: 10,
        sodiumPer100: 2,
      },
    });
    await handlers.get("update_my_product")!({ id: "p3", name: "Rolled oats" });
    expect(calls).toHaveLength(2);
    expect(calls[1].method).toBe("PUT");
    expect(calls[1].body.name).toBe("Rolled oats");
    expect(calls[1].body.brand).toBe("Mill");
    expect(calls[1].body.fiberPer100).toBe(10);
    expect(calls[1].body.sodiumPer100).toBe(2);
    expect(calls[1].body.isPublic).toBeUndefined();
  });

  it("toggles community sharing on update only when shareWithCommunity is set", async () => {
    wire();
    stubFetch({
      "/products/p3b": {
        id: "p3b",
        name: "Oats",
        baseUnit: "g",
        caloriesPer100: 380,
        proteinPer100: 13,
        carbsPer100: 68,
        fatPer100: 7,
        isPublic: false,
      },
    });
    await handlers.get("update_my_product")!({ id: "p3b", shareWithCommunity: true });
    expect(calls).toHaveLength(2);
    expect(calls[1].body.isPublic).toBe(true);
    expect(calls[1].body.shareWithCommunity).toBeUndefined();
  });

  it("deletes by id and requires the nutrition write scope", async () => {
    wire();
    stubFetch({ "/products/p4": {} });
    await handlers.get("delete_my_product")!({ id: "p4" });
    expect(calls[0].method).toBe("DELETE");
    expect(calls[0].url).toContain("/products/p4");
    wire("nutrition:read");
    await expect(handlers.get("delete_my_product")!({ id: "p4" })).rejects.toMatchObject({ status: 403 });
  });
});

describe("water", () => {
  it("log_water sends amount in ml", async () => {
    wire();
    stubFetch({ "/water/log": { id: "w1" } });
    await handlers.get("log_water")!({ amountMl: 250 });
    expect(calls[0].body.amount).toBe(250);
  });

  it("log_water sends the user's day as the backend's date", async () => {
    wire();
    stubFetch({ "/water/log": { id: "w1" } });
    await handlers.get("log_water")!({ amountMl: 250, localDate: "2026-12-22" });
    expect(calls[0].body.date).toBe("2026-12-22");
  });

  const drink = (id: string, amount: number, date: string, hour: string) => ({
    id,
    amount,
    date,
    timestamp: `${date}T${hour}:00:00.000Z`,
  });
  // The shape of GET /water/history: one summary per day, oldest first.
  const history = {
    success: true,
    data: [
      { date: "2026-12-20", total: 100, goal: 2000, entries: [drink("a", 100, "2026-12-20", "09")] },
      {
        date: "2026-12-21",
        total: 500,
        goal: 2000,
        entries: [drink("b", 200, "2026-12-21", "08"), drink("c", 300, "2026-12-21", "19")],
      },
    ],
  };

  it("get_water_history reports daily totals and entries, newest first", async () => {
    wire();
    stubFetch({ "/water/history": history });
    const out = await handlers.get("get_water_history")!({ from: "2026-12-21", to: "2026-12-21", limit: 1 });
    expect(out.structuredContent).toEqual({
      days: [{ date: "2026-12-21", total_ml: 500, goal_ml: 2000 }],
      entries: [{ id: "c", amount_ml: 300, date: "2026-12-21", time: "2026-12-21T19:00:00.000Z" }],
    });
    expect(calls[0].url).toContain("period=week");
    expect(calls[0].url).toContain("date=2026-12-21");
  });

  it("get_water_history asks for a month only when a week cannot reach `from`", async () => {
    wire();
    stubFetch({ "/water/history": history });
    await handlers.get("get_water_history")!({ from: "2026-12-15", to: "2026-12-21" });
    await handlers.get("get_water_history")!({ from: "2026-12-14", to: "2026-12-21" });
    expect(calls[0].url).toContain("period=week");
    expect(calls[1].url).toContain("period=month");
  });
});

describe("training", () => {
  it("log_activity converts minutes to seconds", async () => {
    wire();
    stubFetch({ "/activity": { id: "a1" } });
    await handlers.get("log_activity")!({ type: "running", name: "Poranny bieg", durationMin: 30, distanceKm: 5 });
    expect(calls[0].body.duration).toBe(1800);
    expect(calls[0].body.distance).toBe(5);
  });

  it("get_training_plan lists both plan types", async () => {
    wire();
    stubFetch({ "/training-plans": [{ id: "t1", name: "Maraton" }], "/workout-plans": [{ id: "w1", name: "Push" }] });
    const out = await handlers.get("get_training_plan")!({});
    expect(out.content[0].text).toContain("Maraton");
    expect(out.content[0].text).toContain("Push");
  });
});

describe("progress", () => {
  it("add_measurement POSTs weight", async () => {
    wire();
    stubFetch({ "/measurements": { id: "m1" } });
    await handlers.get("add_measurement")!({ weight: 82.5 });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].body.weight).toBe(82.5);
  });

  it("add_measurement POSTs a whole report and keeps a bare date on its day", async () => {
    wire();
    stubFetch({ "/measurements": { id: "m2" } });
    await handlers.get("add_measurement")!({
      date: "2026-03-02",
      weight: 70,
      muscleMassKg: 30,
      phaseAngle: 5.5,
      segmentalAnalysis: { fat: { trunk: { kg: 8, percent: 150 } } },
    });
    expect(calls[0].body).toMatchObject({
      date: "2026-03-02T12:00:00Z",
      muscleMassKg: 30,
      phaseAngle: 5.5,
      segmentalAnalysis: { fat: { trunk: { kg: 8, percent: 150 } } },
    });
  });

  it("get_goals trims to id/type/values", async () => {
    wire();
    stubFetch({
      // The shape GET /goals really returns: a paginated list under data.entries.
      "/goals": {
        data: {
          entries: [
            {
              id: "g1",
              type: "weight",
              name: "Waga",
              currentValue: 82,
              targetValue: 78,
              unit: "kg",
              isActive: true,
              isCompleted: false,
            },
          ],
        },
      },
    });
    const out = await handlers.get("get_goals")!({});
    expect(out.content[0].text).toContain("Waga");
  });
});

describe("recipes", () => {
  it("filters by maxTimeMin and caps the list", async () => {
    wire();
    stubFetch({
      "/recipes/discovery": {
        sections: [
          {
            key: "fit",
            items: [
              {
                id: "r1",
                title: "Szybka",
                calories: 400,
                proteinGrams: 30,
                carbsGrams: 20,
                fatGrams: 10,
                durationMinutes: 15,
                servings: 2,
              },
              {
                id: "r2",
                title: "Wolna",
                calories: 400,
                proteinGrams: 30,
                carbsGrams: 20,
                fatGrams: 10,
                durationMinutes: 120,
                servings: 2,
              },
            ],
          },
        ],
      },
    });
    const out = await handlers.get("get_recipe_suggestions")!({ maxTimeMin: 30, limit: 5 });
    expect(out.content[0].text).toContain("Szybka");
    expect(out.content[0].text).not.toContain("Wolna");
  });
});

describe("recipes CRUD", () => {
  it("create_recipe POSTs ingredients and steps", async () => {
    wire();
    stubFetch({ "/recipes": { id: "r1", name: "Kopytka", servings: 4, prepTimeMinutes: 20, cookTimeMinutes: 15 } });
    const out = await handlers.get("create_recipe")!({
      name: "Kopytka",
      prepTimeMinutes: 20,
      cookTimeMinutes: 15,
      servings: 4,
      ingredients: [{ productName: "Ziemniaki", amount: 500, unit: "g" }],
      steps: [{ instruction: "Ugotuj ziemniaki" }],
    });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].body.ingredients[0].productName).toBe("Ziemniaki");
    expect(out.content[0].text).toContain("Kopytka");
  });

  it("get_recipe returns numbered steps and ingredients", async () => {
    wire();
    stubFetch({
      "/recipes/r1": {
        id: "r1",
        name: "X",
        ingredients: [{ productName: "Mąka", amount: 200, unit: "g" }],
        steps: [{ instruction: "Wymieszaj" }],
      },
    });
    const out = await handlers.get("get_recipe")!({ id: "r1" });
    expect(out.content[0].text).toContain("Mąka");
    expect(out.content[0].text).toContain('"step":1');
  });

  it("delete_recipe hits the id URL", async () => {
    wire();
    stubFetch({ "/recipes/r9": {} });
    await handlers.get("delete_recipe")!({ id: "r9" });
    expect(calls[0].method).toBe("DELETE");
    expect(calls[0].url).toContain("/recipes/r9");
  });
});

describe("exercise catalog", () => {
  it("search_exercises trims to id/name/muscle and adds absolute media", async () => {
    wire();
    stubFetch({
      "/exercises": {
        exercises: [
          {
            id: "e1",
            name: "Bench Press",
            category: "CHEST",
            muscleGroup: "Pectoralis",
            equipment: "Barbell",
            gifUrl: "/uploads/exercises/gifs/0001.gif",
            thumbnailUrl: "/uploads/exercises/thumbnails/0001.jpg",
          },
        ],
      },
    });
    const out = await handlers.get("search_exercises")!({ search: "bench" });
    // Not the public-only list: the user's own exercises must be findable too.
    expect(calls[0].url).not.toContain("/global");
    const text = out.content[0].text;
    expect(text).toContain("Bench Press");
    expect(text).toContain("Pectoralis");
    expect(text).toContain("https://fitaily.com/uploads/exercises/gifs/0001.gif");
    expect(text).toContain("https://fitaily.com/uploads/exercises/thumbnails/0001.jpg");
  });

  it("create_exercise posts a user-owned exercise", async () => {
    wire();
    stubFetch({ "/exercises": { id: "e9", name: "Plank", category: "CORE", gifUrl: null, thumbnailUrl: null } });
    const out = await handlers.get("create_exercise")!({
      name: "Plank",
      category: "CORE",
      instructions: "Hold a straight line.",
      submitForReview: true,
    });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].body.submitForReview).toBe(true);
    expect(calls[0].body.description).toBe("Hold a straight line.");
    expect(out.content[0].text).toContain("Plank");
  });

  it("set_exercise_media posts the gif url to the media endpoint", async () => {
    wire();
    stubFetch({
      "/exercises/e1/media": {
        id: "e1",
        name: "Plank",
        category: "CORE",
        gifUrl: "/uploads/exercises/gifs/e1.gif",
        thumbnailUrl: "/uploads/exercises/thumbnails/e1.jpg",
      },
    });
    const out = await handlers.get("set_exercise_media")!({ exerciseId: "e1", gifUrl: "https://x.test/plank.gif" });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].url).toContain("/exercises/e1/media");
    expect(calls[0].body.gifUrl).toBe("https://x.test/plank.gif");
    expect(out.content[0].text).toContain("https://fitaily.com/uploads/exercises/gifs/e1.gif");
  });
});

describe("workout plans", () => {
  it("create_workout_plan assigns orderIndex from position", async () => {
    wire();
    stubFetch({
      "/workout-plans": { id: "p1", name: "Push", exercises: [{ exerciseId: "e1", sets: 4, reps: "8-12" }] },
    });
    const out = await handlers.get("create_workout_plan")!({
      name: "Push",
      exercises: [
        { exerciseId: "e1", sets: 4, reps: "8-12" },
        { exerciseId: "e2", sets: 3 },
      ],
    });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].body.exercises[0].orderIndex).toBe(0);
    expect(calls[0].body.exercises[1].orderIndex).toBe(1);
    expect(out.content[0].text).toContain("Push");
  });

  it("update_workout_plan replaces the exercise list only when sent", async () => {
    wire();
    stubFetch({ "/workout-plans/p1": { id: "p1", name: "Push B", exercises: [] } });
    await handlers.get("update_workout_plan")!({ id: "p1", name: "Push B" });
    expect(calls[0].method).toBe("PUT");
    expect(calls[0].body.exercises).toBeUndefined();
  });

  it("get_workout_plans lists templates", async () => {
    wire();
    stubFetch({
      "/workout-plans": [
        { id: "p1", name: "Push", exercises: [{ exerciseId: "e1", sets: 3, exercise: { name: "Bench" } }] },
      ],
    });
    const out = await handlers.get("get_workout_plans")!({});
    expect(out.content[0].text).toContain("Bench");
  });
});

describe("recipe catalog", () => {
  it("passes nutrition filters and keeps pagination metadata", async () => {
    wire();
    stubFetch({
      "/recipes/public": {
        data: [
          {
            id: "r1",
            name: "Kurczak",
            slug: "kurczak",
            servings: 2,
            totalTimeMinutes: 25,
            nutrition: { caloriesPerServing: 380, proteinPerServing: 42, carbsPerServing: 12, fatPerServing: 14 },
            rating: { average: 4.5, count: 2 },
            tags: [{ slug: "high-protein", label: "High protein" }],
          },
        ],
        pagination: { page: 2, limit: 10, total: 23, totalPages: 3, hasNext: true, hasPrev: true },
      },
    });
    const out = await handlers.get("search_public_recipes")!({
      search: "kurczak",
      minProtein: 30,
      maxCalories: 500,
      sort: "protein_desc",
      page: 2,
      limit: 10,
    });
    const text = out.content[0].text;
    expect(text).toContain("high-protein");
    expect(text).toContain('"total":23');
    expect(calls[0].url).toContain("minProtein=30");
    expect(calls[0].url).toContain("maxCalories=500");
    expect(calls[0].url).toContain("sort=protein_desc");
    expect(calls[0].url).toContain("page=2");
  });

  it("get_recipe_tags lists slugs with counts", async () => {
    wire();
    stubFetch({ "/recipes/tags": { data: [{ slug: "vegan", label: "Vegan", count: 6 }] } });
    const out = await handlers.get("get_recipe_tags")!({});
    expect(out.content[0].text).toContain("vegan");
    expect(out.content[0].text).toContain("6");
  });

  it("get_recipe fetches a public recipe by slug", async () => {
    wire();
    stubFetch({
      "/recipes/public/kurczak": {
        id: "r1",
        name: "Kurczak",
        slug: "kurczak",
        servings: 2,
        nutrition: { caloriesPerServing: 380, proteinPerServing: 42 },
        ingredients: [{ productName: "Pierś", amount: 400, unit: "g" }],
        steps: [{ instruction: "Upiecz" }],
      },
    });
    const out = await handlers.get("get_recipe")!({ slug: "kurczak" });
    expect(out.content[0].text).toContain("Pierś");
    expect(out.content[0].text).toContain("kcal_per_serving");
    expect(calls[0].url).toContain("/recipes/public/kurczak");
  });

  it("get_recipe fetches a saved recipe by id", async () => {
    wire();
    stubFetch({
      "/recipes/r1": {
        id: "r1",
        name: "Rosół",
        servings: 4,
        ingredients: [{ productName: "Kurczak", amount: 1, unit: "szt" }],
        steps: [{ instruction: "Ugotuj" }],
      },
    });
    const out = await handlers.get("get_recipe")!({ id: "r1" });
    expect(out.content[0].text).toContain("Kurczak");
    expect(calls[0].url).toContain("/recipes/r1");
  });

  it("favorite_recipe toggles POST/DELETE", async () => {
    wire();
    stubFetch({ "/recipes/r1/favorite": {} });
    await handlers.get("favorite_recipe")!({ recipeId: "r1", favorite: true });
    await handlers.get("favorite_recipe")!({ recipeId: "r1", favorite: false });
    expect(calls[0].method).toBe("POST");
    expect(calls[1].method).toBe("DELETE");
  });

  it("favorite and rating refusals say why, and favoriting twice is fine", async () => {
    wire();
    stubFetch({
      "/recipes/private/favorite": { __status: 403 },
      "/recipes/private/rate": { __status: 403 },
      "/recipes/again/favorite": { __status: 409 },
    });
    await expect(handlers.get("favorite_recipe")!({ recipeId: "private" })).rejects.toThrow("Only public recipes");
    await expect(handlers.get("rate_recipe")!({ recipeId: "private", rating: 5 })).rejects.toThrow("other people");
    const out = await handlers.get("favorite_recipe")!({ recipeId: "again" });
    expect(out.content[0].text).toContain('"favorite":true');
  });

  it("rate_recipe posts the star value", async () => {
    wire();
    stubFetch({ "/recipes/r1/rate": { rating: 4 } });
    const out = await handlers.get("rate_recipe")!({ recipeId: "r1", rating: 4 });
    expect(calls[0].body.rating).toBe(4);
    expect(out.content[0].text).toContain('"rating":4');
  });
});

describe("meal suggestions", () => {
  it("suggest_meal returns the budget and ranked picks", async () => {
    wire();
    stubFetch({
      "/meals/meal-suggestion/suggestions": {
        data: {
          mealTarget: { calories: 500, protein: 40, carbs: 50, fat: 15 },
          dailyRemaining: { calories: 1200, protein: 90, carbs: 120, fat: 40 },
          suggestions: [
            { source: "recipe", recipeId: "r1", recipeName: "Kurczak", projected: { calories: 480 }, matchScore: 88 },
            { source: "habit", recipeName: "Skyr", items: [{ name: "Skyr", amount: 150, unit: "g" }] },
          ],
          offerAiFallback: false,
        },
      },
    });
    const out = await handlers.get("suggest_meal")!({ mealType: "dinner", date: "2026-10-19" });
    expect(out.content[0].text).toContain("Kurczak");
    expect(JSON.parse(out.content[0].text).suggestions[1].items).toEqual([{ name: "Skyr", amount: 150, unit: "g" }]);
    expect(calls[0].url).toContain("mealType=dinner");
  });
});

describe("meal estimation", () => {
  it("estimate_meal posts the description and maps the AI totals", async () => {
    wire();
    stubFetch({
      "/analyze-food-text": {
        foodItems: [{ name: "Jajecznica", portion: "3 jajka", calories: 280, protein: 18, carbs: 1, fat: 22 }],
        total: { calories: 280, protein: 18, carbs: 1, fat: 22 },
      },
    });
    const out = await handlers.get("estimate_meal")!({ description: "jajecznica z 3 jajek", language: "pl" });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].url).toContain("/analyze-food-text");
    expect(calls[0].body).toMatchObject({ description: "jajecznica z 3 jajek", language: "pl" });
    const body = JSON.parse(out.content[0].text);
    expect(body.is_estimate).toBe(true);
    expect(body.totals.kcal).toBe(280);
    expect(body.items[0].name).toBe("Jajecznica");
  });

  it("estimate_meal requires the nutrition:read scope", async () => {
    wire("training:read");
    await expect(handlers.get("estimate_meal")!({ description: "jajecznica" })).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe("diet plans", () => {
  it("get_diet_plans trims to headline targets", async () => {
    wire();
    stubFetch({
      "/diet-plans": {
        plans: [
          {
            id: "p1",
            name: "Balanced 7d",
            durationDays: 7,
            dietTemplate: "balanced",
            isActive: true,
            dailyCalorieTarget: 2000,
            dailyProteinTarget: 150,
            days: [{ dayNumber: 1, meals: [] }],
          },
        ],
      },
    });
    const out = await handlers.get("get_diet_plans")!({});
    expect(out.content[0].text).toContain("Balanced 7d");
    expect(out.content[0].text).toContain("daily_targets");
  });

  it("get_diet_plan expands meals and sums day macros", async () => {
    wire();
    stubFetch({
      "/diet-plans/p1": {
        plan: {
          id: "p1",
          name: "Plan",
          durationDays: 1,
          days: [
            {
              dayNumber: 1,
              dayOfWeek: 1,
              meals: [{ mealType: "lunch", recipeName: "Kurczak", calories: 500, protein: 40, carbs: 30, fat: 20 }],
            },
          ],
        },
      },
    });
    const out = await handlers.get("get_diet_plan")!({ id: "p1" });
    expect(out.content[0].text).toContain("Kurczak");
    expect(out.content[0].text).toContain('"protein_g":40');
  });

  it("generate_diet_plan posts targets and returns the plan", async () => {
    wire();
    stubFetch({ "/diet-plans/generate": { full: { id: "p2", name: "High protein", days: [] } } });
    const out = await handlers.get("generate_diet_plan")!({
      template: "highprotein",
      calorieTarget: 2200,
      durationDays: 7,
      plannedStartDate: "2026-10-20",
    });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].body.template).toBe("highprotein");
    expect(calls[0].body.calorieTarget).toBe(2200);
    expect(out.content[0].text).toContain("High protein");
  });

  it("activate/extend hit their endpoints", async () => {
    wire();
    stubFetch({
      "/diet-plans/p1/activate": { updated: { id: "p1", startDate: "2026-10-20" } },
      "/diet-plans/p1/extend": { durationDays: 14 },
    });
    await handlers.get("activate_diet_plan")!({ id: "p1", startDate: "2026-10-20" });
    await handlers.get("extend_diet_plan")!({ id: "p1", additionalDays: 7 });
    expect(calls[0].url).toContain("/diet-plans/p1/activate");
    expect(calls[1].method).toBe("PATCH");
    expect(calls[1].body.additionalDays).toBe(7);
  });
});

describe("profile, coach and dashboard", () => {
  it("get_profile maps body data", async () => {
    wire();
    stubFetch({
      "/auth/me": {
        id: "u1",
        displayName: "Rafał",
        height: 180,
        language: "pl",
        targetWeight: 78,
        dailyCaloriesGoal: 2200,
      },
      "/measurements/latest": { weight: 82, date: "2026-10-18" },
    });
    const out = await handlers.get("get_profile")!({});
    expect(out.content[0].text).toContain("Rafał");
    expect(out.content[0].text).toContain('"weight_kg":82');
    expect(out.content[0].text).toContain('"target_weight_kg":78');
  });

  it("get_coach_plan returns active=false when missing", async () => {
    wire();
    stubFetch({ "/coach/profile": { __status: 404 } });
    const out = await handlers.get("get_coach_plan")!({});
    expect(out.content[0].text).toContain('"active":false');
  });

  it("get_dashboard_summary maps headline stats", async () => {
    wire();
    stubFetch({ "/dashboard/stats": { calories: 1400, workouts: 3, weight: 81.5, records: 2 } });
    const out = await handlers.get("get_dashboard_summary")!({});
    expect(out.content[0].text).toContain('"workouts_this_week":3');
  });
});

describe("period stats", () => {
  it("get_nutrition_stats passes the resolved range", async () => {
    wire();
    stubFetch({
      "/nutrition/stats": { totals: { calories: 14000 }, averagePerDay: { calories: 2000 }, entryCount: 42 },
    });
    const out = await handlers.get("get_nutrition_stats")!({ from: "2026-10-01", to: "2026-10-10" });
    expect(calls[0].url).toContain("startDate=2026-10-01");
    // To the end of the last day, so meals logged on it are counted.
    expect(calls[0].url).toContain("endDate=2026-10-10T23%3A59%3A59.999Z");
    // Averaged over the ten asked days, not taken from the API.
    expect(out.content[0].text).toContain('"average_per_day":{"calories":1400}');
  });

  it("get_activity_stats trims by type", async () => {
    wire();
    stubFetch({
      "/activity/stats": {
        totals: { duration: 3600, caloriesBurned: 500, distance: 10 },
        byType: { running: { count: 2 } },
      },
      "/workouts": [],
    });
    const out = await handlers.get("get_activity_stats")!({ from: "2026-10-01", to: "2026-10-02" });
    const text = out.content[0].text;
    expect(text).toContain('"by_type":{"running":{"duration_min":0');
    expect(text).toContain('"totals":{"duration_min":60,"calories_burned":500,"distance_km":10}');
    expect(text).toContain('"average_per_day":{"duration_min":30,"calories_burned":250,"distance_km":5}');
  });

  it("get_activity_stats adds strength workouts that are not imported activities", async () => {
    wire();
    stubFetch({
      "/activity/stats": { totals: { duration: 0, caloriesBurned: 0, distance: 0 }, byType: {} },
      "/workouts": [
        { date: "2026-10-01T10:00:00Z", status: "COMPLETED", duration: 80, burnedCalories: 292 },
        { date: "2026-10-02T10:00:00Z", status: "COMPLETED", duration: 30, burnedCalories: 100, activityId: "a1" },
        { date: "2026-10-02T11:00:00Z", status: "IN_PROGRESS" },
        { date: "2026-09-01T10:00:00Z", status: "COMPLETED", duration: 60, burnedCalories: 500 },
      ],
    });
    const out = await handlers.get("get_activity_stats")!({ from: "2026-10-01", to: "2026-10-02" });
    const text = out.content[0].text;
    expect(text).toContain('"totals":{"duration_min":80,"calories_burned":292,"distance_km":0}');
    expect(text).toContain('"strength_workout":{"duration_min":80,"calories_burned":292,"distance_km":0,"count":1}');
  });

  it("get_measurement_stats maps body metrics", async () => {
    wire();
    stubFetch({ "/measurements/stats": { count: 5, weight: { min: 80, max: 83, avg: 81.4, latest: 81, first: 83 } } });
    const out = await handlers.get("get_measurement_stats")!({});
    expect(out.content[0].text).toContain('"count":5');
  });

  it("get_goal_progress joins goals with their progress", async () => {
    wire();
    stubFetch({
      "/goals/progress": { data: [{ goalId: "g1", remaining: 3, percentComplete: 62.5, isOnTrack: true }] },
      "/goals?": {
        data: { entries: [{ id: "g1", type: "weight", name: "Waga", currentValue: 82, targetValue: 79, unit: "kg" }] },
      },
      "/goals": {
        data: { entries: [{ id: "g1", type: "weight", name: "Waga", currentValue: 82, targetValue: 79, unit: "kg" }] },
      },
    });
    const out = await handlers.get("get_goal_progress")!({});
    expect(out.content[0].text).toContain("Waga");
    expect(out.content[0].text).toContain('"percent":62.5');
  });

  it("get_forecast posts the metric and maps confidence bands", async () => {
    wire();
    stubFetch({
      "/predictions/forecast": {
        success: true,
        metric: "weight",
        unit: "kg",
        engineType: "timesfm",
        forecast: [{ date: "2026-10-20T00:00:00.000Z", value: 81.9, confidenceLower: 81.2, confidenceUpper: 82.6 }],
      },
    });
    const out = await handlers.get("get_forecast")!({ metric: "weight", predictionDays: 7 });
    const forecastCall = calls.find((c) => c.url.includes("/predictions/forecast"))!;
    expect(forecastCall.method).toBe("POST");
    expect(forecastCall.body.metric).toBe("weight");
    expect(forecastCall.body.predictionDays).toBe(7);
    expect(out.content[0].text).toContain('"lower":81.2');
  });

  it("query_nutrition_history aggregates by product", async () => {
    wire();
    stubFetch({
      "/stats/nutrition-history": {
        data: [
          {
            foodName: "Skyr",
            productBarcode: null,
            occurrences: 4,
            avgCalories: 120,
            avgProtein: 18,
            avgCarbs: 6,
            avgFat: 1,
          },
          {
            foodName: "Jajka",
            productBarcode: null,
            occurrences: 2,
            avgCalories: 140,
            avgProtein: 12,
            avgCarbs: 1,
            avgFat: 10,
          },
        ],
      },
    });
    const out = await handlers.get("query_nutrition_history")!({ from: "2026-10-01", to: "2026-10-19" });
    const text = out.content[0].text;
    expect(text).toContain("Skyr");
    expect(text).toContain('"times":4');
    expect(calls[0].url).toContain("startDate=2026-10-01");
    expect(calls[0].url).toContain("endDate=2026-10-19");
  });

  it("get_metric_trend returns the chart-friendly series", async () => {
    wire();
    stubFetch({
      "/stats/metric-trend": {
        data: {
          category: "measurement",
          metric: "weight",
          unit: "kg",
          points: [
            { date: "2026-10-18", value: 75.2 },
            { date: "2026-10-19", value: 74.8 },
          ],
          delta: -0.4,
          startValue: 75.2,
          endValue: 74.8,
        },
      },
    });
    const out = await handlers.get("get_metric_trend")!({
      category: "measurement",
      metric: "weight",
      from: "2026-10-01",
      to: "2026-10-19",
    });
    const text = out.content[0].text;
    expect(text).toContain('"category":"measurement"');
    expect(text).toContain('"delta":-0.4');
    expect(text).toContain('"endValue":74.8');
    expect(calls.find((c) => c.url.includes("/stats/metric-trend"))!.url).toContain("category=measurement");
  });

  it("meal sets refuse unknown item ids and can be deleted", async () => {
    wire();
    stubFetch({
      "/meal-sets/s1/log": { entries: [] },
      "/meal-sets": { sets: [{ id: "s1", name: "Eggs", items: [{ id: "i1" }] }] },
    });
    await expect(
      handlers.get("log_meal_set")!({ setId: "s1", mealType: "lunch", changes: [{ itemId: "nope", amount: 2 }] }),
    ).rejects.toThrow('No product "nope"');
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    await handlers.get("log_meal_set")!({ setId: "s1", mealType: "lunch", changes: [{ itemId: "i1", amount: 2 }] });
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
    await handlers.get("delete_meal_set")!({ id: "s1" });
    expect(calls.at(-1)).toMatchObject({ method: "DELETE" });
  });

  it("logging accepts a plain date or a time with an offset", async () => {
    wire();
    stubFetch({ "/water/log": { id: "w1" }, "/nutrition": { id: "m1" }, "/activity": { id: "a1" } });
    for (const name of ["add_meal", "log_water", "log_activity"]) {
      const schema = definitions.get(name)!.inputSchema.shape.date;
      expect(schema.safeParse("2026-10-19").success).toBe(true);
      expect(schema.safeParse("2026-10-19T08:30:00+02:00").success).toBe(true);
      expect(schema.safeParse("yesterday").success).toBe(false);
    }
    await handlers.get("log_water")!({ amountMl: 250, date: "2026-10-19" });
    expect(calls[0].body).toMatchObject({ timestamp: "2026-10-19T12:00:00Z", date: "2026-10-19" });
  });

  it("weight trends keep their values in imperial units and in the summary", async () => {
    wire();
    stubFetch({
      "/auth/me": { data: { units: "imperial" } },
      "/stats/metric-trend": { data: { unit: "kg", points: [{ date: "2026-10-19", value: 80 }] } },
    });
    const trend = await handlers.get("get_metric_trend")!({ category: "measurement", metric: "weight" });
    expect(trend.content[0].text).toContain('"value":176.4');
    const summary = await handlers.get("get_progress_summary")!({});
    expect(summary.content[0].text).toContain('"weight_kg":[{"date":"2026-10-19","weight":80}]');
    expect(summary.content[0].text).toContain('"weight_lbs":[{"date":"2026-10-19","weight":176.4}]');
  });

  it("get_metric_trend with metricId uses the analytics series", async () => {
    wire();
    stubFetch({
      "/analytics/metric-trend": {
        data: {
          metric: "nutrition.calories",
          unit: "kcal",
          points: [{ date: "2026-10-19", value: 2100 }],
          daysWithData: 1,
        },
      },
    });
    const out = await handlers.get("get_metric_trend")!({
      metricId: "nutrition.calories",
      from: "2026-10-01",
      to: "2026-10-19",
    });
    expect(out.content[0].text).toContain("nutrition.calories");
    expect(calls.find((c) => c.url.includes("/analytics/metric-trend"))!.url).toContain("metric=nutrition.calories");
  });

  it("get_metric_trend metricId requires the analytics scope", async () => {
    wire("progress:read");
    stubFetch({ "/analytics/metric-trend": { data: {} } });
    await expect(handlers.get("get_metric_trend")!({ metricId: "nutrition.calories" })).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe("strength stats", () => {
  it("get_personal_records lists current records with deltas", async () => {
    wire();
    stubFetch({
      "/exercises/records/all": {
        data: [
          {
            exerciseId: "e1",
            exerciseName: "Bench Press",
            recordType: "ONE_RM",
            value: 100,
            unit: "kg",
            previousValue: 95,
            achievedAt: "2026-10-10T10:00:00Z",
          },
        ],
      },
    });
    const out = await handlers.get("get_personal_records")!({});
    expect(out.content[0].text).toContain("Bench Press");
    expect(out.content[0].text).toContain('"previous_value":95');
  });

  it("get_exercise_history passes months", async () => {
    wire();
    stubFetch({
      "/workouts/exercise-history/e1": {
        data: [{ date: "2026-10-10", sets: [{ reps: 8, weight: 80, isCompleted: true }] }],
      },
    });
    await handlers.get("get_exercise_history")!({ exerciseId: "e1", months: 6 });
    expect(calls.find((c) => c.url.includes("exercise-history"))!.url).toContain("months=6");
  });

  it("get_muscle_activation defaults since to 30 days ago", async () => {
    wire();
    stubFetch({
      "/workouts/muscle-activation": { exercises: [{ exerciseId: "e1", name: "Squat", completedSets: 12 }] },
    });
    const out = await handlers.get("get_muscle_activation")!({});
    expect(calls[0].url).toContain("since=");
    expect(out.content[0].text).toContain("Squat");
  });
});

describe("fridge and shopping list", () => {
  it("get_fridge trims the inventory", async () => {
    wire();
    stubFetch({
      "/fridge": { data: [{ id: "f1", name: "Jajka", quantity: "10", category: "dairy", expiryDate: "2026-10-25" }] },
    });
    const out = await handlers.get("get_fridge")!({});
    expect(out.content[0].text).toContain("Jajka");
  });

  it("add_fridge_item posts the item", async () => {
    wire();
    stubFetch({ "/fridge": { id: "f2" } });
    await handlers.get("add_fridge_item")!({
      name: "Skyr",
      quantity: "2",
      category: "dairy",
      expiryDate: "2026-10-30",
    });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].body.name).toBe("Skyr");
  });

  it("get_shopping_list lists items", async () => {
    wire();
    stubFetch({
      "/shopping-list": { data: { id: "l1", name: "Lista", items: [{ id: "i1", name: "Mleko", isCompleted: false }] } },
    });
    const out = await handlers.get("get_shopping_list")!({});
    expect(out.content[0].text).toContain("Mleko");
  });

  it("update_shopping_item ticks an item off", async () => {
    wire();
    stubFetch({ "/shopping-list/items/i1": { id: "i1", isCompleted: true } });
    const out = await handlers.get("update_shopping_item")!({ id: "i1", isCompleted: true });
    // Ticking is a purchase: it also puts the item in the kitchen.
    expect(calls.map((c) => c.method)).toEqual(["POST"]);
    expect(out.content[0].text).toContain('"completed":true');
  });

  it("undo_kitchen_use gives back every meal", async () => {
    wire();
    stubFetch({ "/kitchen/entries/m1": {}, "/kitchen/entries/m2": {} });
    await handlers.get("undo_kitchen_use")!({ mealIds: ["m1", "m2"] });
    expect(calls.map((c) => c.method)).toEqual(["DELETE", "DELETE"]);
  });
});

describe("agent memory", () => {
  it("lists only the saved memory response", async () => {
    wire();
    stubFetch({
      "/agent-memory": {
        success: true,
        data: {
          memories: [
            {
              id: "memory-1",
              category: "preference",
              memoryKey: "food",
              value: "vegetarian",
            },
          ],
        },
      },
    });

    const result = await handlers.get("list_agent_memory")!({});
    expect(calls[0].method).toBe("GET");
    expect(result.content[0].text).toContain("vegetarian");
  });

  it("writes and deletes memory through the scoped API", async () => {
    wire();
    stubFetch({
      "/agent-memory": { success: true, data: { id: "memory-1" } },
      "/agent-memory/memory-1": {
        success: true,
        data: { deleted: true },
      },
    });

    await handlers.get("save_agent_memory")!({
      category: "preference",
      memoryKey: "food",
      value: "vegetarian",
    });
    await handlers.get("delete_agent_memory")!({ id: "memory-1" });

    expect(calls.map(({ method }) => method)).toEqual(["POST", "DELETE"]);
    expect(calls[0].body).toMatchObject({
      category: "preference",
      memoryKey: "food",
      value: "vegetarian",
    });
    expect(calls[1].url).toContain("/agent-memory/memory-1");
  });
});

describe("tool registry", () => {
  it("registers every advertised tool exactly once", () => {
    wire();
    const names = [...handlers.keys()];
    expect(new Set(names).size).toBe(names.length);
    for (const name of [
      "get_diet_plans",
      "get_diet_plan",
      "generate_diet_plan",
      "get_recipe_tags",
      "get_recipe",
      "get_dashboard_data",
      "suggest_meal",
      "get_profile",
      "get_coach_plan",
      "get_dashboard_summary",
      "get_nutrition_stats",
      "get_activity_stats",
      "get_measurement_stats",
      "get_goal_progress",
      "get_personal_records",
      "get_exercise_history",
      "get_muscle_activation",
      "get_fridge",
      "get_shopping_list",
      "list_agent_memory",
      "save_agent_memory",
      "delete_agent_memory",
    ]) {
      expect(names).toContain(name);
    }
  });
});
