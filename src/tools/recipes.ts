import type { McpServer } from "@modelcontextprotocol/server";
import { createRegisterTool } from "./define-tool.js";
import { z } from "zod";
import { fitailyGet, fitailyGetRaw, fitailySend, FitailyApiError } from "../api/fitaily-client.js";
import { listOf, type DiscoverySection, type RecipeTagRef } from "../api/types.js";
import type { McpAuth } from "../auth/verify.js";
import {
  RecipeSuggestionInput,
  ListRecipesInput,
  PublicRecipesInput,
  RecipeFavoriteInput,
  RateRecipeInput,
  GetRecipeInput,
  CreateRecipeInput,
  UpdateRecipeInput,
  DeleteRecipeInput,
  EmptyInput,
} from "../schemas/common.js";
import { jsonResult } from "../utils/result.js";

interface RawRecipe {
  id: string;
  name: string;
  localizedName?: string | null;
  description?: string | null;
  servings?: number;
  prepTimeMinutes?: number;
  cookTimeMinutes?: number;
  totalTimeMinutes?: number;
  isPublic?: boolean;
  slug?: string | null;
  imageUrl?: string | null;
  ingredients?: Array<{ productName?: string; amount?: number; unit?: string }>;
  steps?: Array<{ instruction?: string }>;
  tags?: Array<{ name?: string; slug?: string; label?: string } | string>;
  nutrition?: {
    caloriesPerServing?: number;
    proteinPerServing?: number;
    carbsPerServing?: number;
    fatPerServing?: number;
  } | null;
  rating?: { average?: number; count?: number } | null;
}

function tagLabels(r: RawRecipe): string[] {
  return (r.tags || [])
    .map((t) => (typeof t === "string" ? t : (t.label ?? t.name ?? t.slug ?? null)))
    .filter((t): t is string => Boolean(t));
}

/** `[{slug,label}]` — the slug is what filters accept, the label is for prose. */
function tagRefs(r: RawRecipe): Array<{ slug: string; label: string | null }> {
  return (r.tags || [])
    .map((t) => {
      if (typeof t === "string") return { slug: t, label: null };
      const slug = t.slug ?? t.name ?? null;
      if (!slug) return null;
      return { slug, label: t.label ?? t.name ?? null };
    })
    .filter((t): t is { slug: string; label: string | null } => t !== null);
}

function trimRecipe(r: RawRecipe): object {
  return {
    id: r.id,
    name: r.localizedName ?? r.name,
    servings: r.servings ?? null,
    prep_min: r.prepTimeMinutes ?? null,
    cook_min: r.cookTimeMinutes ?? null,
    total_min: r.totalTimeMinutes ?? null,
    public: r.isPublic ?? false,
    slug: r.slug ?? null,
  };
}

/** Catalog card: trimmed recipe + per-serving nutrition, rating and tags. */
function catalogCard(r: RawRecipe): object {
  return {
    ...trimRecipe(r),
    kcal: r.nutrition?.caloriesPerServing ?? null,
    protein_g: r.nutrition?.proteinPerServing ?? null,
    carbs_g: r.nutrition?.carbsPerServing ?? null,
    fat_g: r.nutrition?.fatPerServing ?? null,
    rating: r.rating?.average ?? null,
    rating_count: r.rating?.count ?? null,
    tags: tagRefs(r),
  };
}

function fullRecipe(r: RawRecipe): object {
  return {
    ...trimRecipe(r),
    description: r.description ?? null,
    image_url: r.imageUrl ?? null,
    kcal_per_serving: r.nutrition?.caloriesPerServing ?? null,
    protein_g_per_serving: r.nutrition?.proteinPerServing ?? null,
    carbs_g_per_serving: r.nutrition?.carbsPerServing ?? null,
    fat_g_per_serving: r.nutrition?.fatPerServing ?? null,
    rating: r.rating?.average ?? null,
    ingredients: (r.ingredients || []).map((i) => ({
      name: i.productName ?? null,
      amount: i.amount ?? null,
      unit: i.unit ?? null,
    })),
    steps: (r.steps || []).map((s, idx) => ({ step: idx + 1, instruction: s.instruction ?? null })),
    tags: tagLabels(r),
  };
}

/** Recipes: discovery, own library, public catalog, favorites, and full CRUD. */
export function registerRecipeTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  const registerTool = createRegisterTool(server, { auth, accessToken });
  registerTool(
    "get_recipe_suggestions",
    {
      title: "Recipe suggestions",
      description:
        "Recipe ideas ranked for the day's remaining calories (same discovery as the app). Filter by meal type and max prep time.",
      inputSchema: RecipeSuggestionInput,
      scope: "nutrition:read",
      access: "read",
    },
    async (input: z.infer<typeof RecipeSuggestionInput>) => {
      const res = await fitailyGet<DiscoverySection[] | { sections?: DiscoverySection[] }>(
        accessToken,
        "/recipes/discovery",
        input.date ? { date: input.date } : {},
      );
      const sections = listOf<DiscoverySection>(res, "sections");
      const limit = input.limit ?? 6;
      const out: object[] = [];
      for (const s of sections) {
        for (const r of s.items || []) {
          if (input.maxTimeMin != null && (r.durationMinutes ?? 9999) > input.maxTimeMin) continue;
          out.push({
            id: r.id,
            title: r.title,
            kcal: r.calories,
            protein_g: r.proteinGrams,
            carbs_g: r.carbsGrams,
            fat_g: r.fatGrams,
            time_min: r.durationMinutes ?? null,
            servings: r.servings,
            reason: r.reason ?? null,
            section: s.key,
          });
          if (out.length >= limit) break;
        }
        if (out.length >= limit) break;
      }
      return jsonResult({ recipes: out });
    },
  );

  registerTool(
    "get_my_recipes",
    {
      title: "Your recipes",
      description: "The user's own saved recipes (id, name, times, servings).",
      inputSchema: ListRecipesInput,
      scope: "nutrition:read",
      access: "read",
    },
    async (input: z.infer<typeof ListRecipesInput>) => {
      const res = await fitailyGet<RawRecipe[] | { recipes?: RawRecipe[] }>(accessToken, "/recipes/my", {
        search: input.search,
      });
      const recipes = listOf<RawRecipe>(res, "recipes", "data");
      return jsonResult({ recipes: recipes.slice(0, input.limit ?? 30).map(trimRecipe) });
    },
  );

  registerTool(
    "search_public_recipes",
    {
      title: "Search public recipes",
      description:
        "Browse the public Fitaily recipe catalog (~300 recipes) with full filters. Search matches the dish name, description AND ingredient names (so 'chicken' finds recipes using chicken). Nutrition filters are per serving. Use sort=protein_desc or calories_asc for macro-targeted picks. Tag coverage is uneven — call get_recipe_tags first to see which tags exist and how many recipes each has. Most public recipes have no ratings yet, so minRatingCount>0 and sort=rating usually return little.",
      inputSchema: PublicRecipesInput,
      scope: "nutrition:read",
      access: "read",
    },
    async (input: z.infer<typeof PublicRecipesInput>) => {
      const res = await fitailyGetRaw<RawRecipe[] | { recipes?: RawRecipe[]; pagination?: unknown }>(
        accessToken,
        "/recipes/public",
        {
          search: input.search,
          tags: input.tags?.join(","),
          minCalories: input.minCalories,
          maxCalories: input.maxCalories,
          minProtein: input.minProtein,
          maxProtein: input.maxProtein,
          minCarbs: input.minCarbs,
          maxCarbs: input.maxCarbs,
          minFat: input.minFat,
          maxFat: input.maxFat,
          maxTotalTime: input.maxTotalTimeMin,
          minRatingCount: input.minRatingCount,
          sort: input.sort,
          page: input.page ?? 1,
          limit: input.limit ?? 20,
        },
      );
      const recipes = listOf<RawRecipe>(res, "recipes", "data");
      return jsonResult({
        recipes: recipes.map(catalogCard),
        pagination: (res as { pagination?: unknown }).pagination ?? null,
      });
    },
  );

  registerTool(
    "get_recipe_tags",
    {
      title: "Recipe tags",
      description:
        "Public recipe tag catalog with recipe counts. Use it before filtering by tags — many diet tags (keto, vegan, dairy-free) cover only a handful of recipes, while high-protein/vegetarian/gluten-free are broad.",
      inputSchema: EmptyInput,
      scope: "nutrition:read",
      access: "read",
    },
    async () => {
      const res = await fitailyGet<RecipeTagRef[]>(accessToken, "/recipes/tags");
      const tags = Array.isArray(res) ? res : [];
      return jsonResult({
        tags: tags.map((t) => ({
          slug: t.slug,
          label: t.label ?? t.name ?? t.slug,
          count: t.count ?? 0,
        })),
      });
    },
  );

  registerTool(
    "get_recipe",
    {
      title: "Recipe details",
      description:
        "Full recipe — by id for the user's saved recipes (from get_my_recipes), or by slug for the public catalog (from search_public_recipes). Returns description, ingredients with amounts, numbered steps and per-serving macros.",
      inputSchema: GetRecipeInput,
      scope: "nutrition:read",
      access: "read",
    },
    async (input: z.infer<typeof GetRecipeInput>) => {
      const r = input.slug
        ? await fitailyGet<RawRecipe>(accessToken, `/recipes/public/${encodeURIComponent(input.slug)}`)
        : await fitailyGet<RawRecipe>(accessToken, `/recipes/${input.id}`);
      return jsonResult(fullRecipe(r));
    },
  );

  registerTool(
    "get_favorite_recipes",
    {
      title: "Favorite recipes",
      description: "Recipes the user marked as favorites.",
      inputSchema: EmptyInput,
      scope: "nutrition:read",
      access: "read",
    },
    async () => {
      const res = await fitailyGet<RawRecipe[] | { recipes?: RawRecipe[] }>(accessToken, "/recipes/favorites");
      const recipes = listOf<RawRecipe>(res, "recipes", "data");
      return jsonResult({ recipes: recipes.map(catalogCard) });
    },
  );

  registerTool(
    "favorite_recipe",
    {
      title: "Update recipe favorite",
      description:
        "WRITE: add or remove a public recipe from favorites. Set favorite=false to remove (defaults to true). Private recipes cannot be favorited. An explicit request to favorite/unfavorite is consent — call it without asking again; otherwise confirm the change first.",
      inputSchema: RecipeFavoriteInput,
      scope: "nutrition:write",
      access: "write",
      idempotent: true,
    },
    async (input: z.infer<typeof RecipeFavoriteInput>) => {
      const favorite = input.favorite ?? true;
      try {
        await fitailySend(accessToken, favorite ? "POST" : "DELETE", `/recipes/${input.recipeId}/favorite`);
      } catch (error) {
        if (!(error instanceof FitailyApiError)) throw error;
        if (error.status === 403) throw new FitailyApiError(403, "Only public recipes can be added to favorites");
        // 409: already a favorite, which is what was asked for.
        if (!(favorite && error.status === 409)) throw error;
      }
      return jsonResult({ recipe_id: input.recipeId, favorite });
    },
  );

  registerTool(
    "rate_recipe",
    {
      title: "Rate a recipe",
      description:
        "WRITE: rate a public recipe 1–5 stars (updates an existing rating). You cannot rate your own recipes. An explicit request to rate is consent — call it without asking again; otherwise show the rating and wait for agreement.",
      inputSchema: RateRecipeInput,
      scope: "nutrition:write",
      access: "destructive",
      openWorld: true,
      idempotent: true,
    },
    async (input: z.infer<typeof RateRecipeInput>) => {
      const res = await fitailySend<{ rating?: number }>(accessToken, "POST", `/recipes/${input.recipeId}/rate`, {
        rating: input.rating,
      }).catch((error) => {
        if (error instanceof FitailyApiError && error.status === 403) {
          throw new FitailyApiError(403, "Only public recipes made by other people can be rated");
        }
        throw error;
      });
      return jsonResult({ recipe_id: input.recipeId, rating: res?.rating ?? input.rating });
    },
  );

  registerTool(
    "create_recipe",
    {
      title: "Create a recipe",
      description:
        "WRITE: save a recipe to the user's library. An explicit request to create it is consent; otherwise confirm the whole recipe first. Ingredients need amount+unit; include per-100g macros when you know them so the app can compute nutrition.",
      inputSchema: CreateRecipeInput,
      scope: "nutrition:write",
      access: "write",
      openWorld: true,
    },
    async (input: z.infer<typeof CreateRecipeInput>) => {
      const created = await fitailySend<RawRecipe>(accessToken, "POST", "/recipes", {
        name: input.name,
        description: input.description,
        prepTimeMinutes: input.prepTimeMinutes,
        cookTimeMinutes: input.cookTimeMinutes,
        servings: input.servings,
        ingredients: input.ingredients,
        steps: input.steps,
        tags: input.tags,
        isPublic: input.isPublic ?? false,
        sourceLanguage: input.sourceLanguage,
      });
      return jsonResult({ recipe: trimRecipe(created) });
    },
  );

  registerTool(
    "update_recipe",
    {
      title: "Update a recipe",
      description:
        "WRITE: edit a recipe by id. Send only the fields that change; ingredients/steps replace the whole list. Confirm with the user first.",
      inputSchema: UpdateRecipeInput,
      scope: "nutrition:write",
      access: "destructive",
      openWorld: true,
    },
    async (input: z.infer<typeof UpdateRecipeInput>) => {
      const { id, ...patch } = input;
      const updated = await fitailySend<RawRecipe>(accessToken, "PUT", `/recipes/${id}`, patch);
      return jsonResult({ recipe: trimRecipe(updated) });
    },
  );

  registerTool(
    "delete_recipe",
    {
      title: "Delete a recipe",
      description: "WRITE: delete a recipe from the user's library. Confirm with the user first.",
      inputSchema: DeleteRecipeInput,
      scope: "nutrition:write",
      access: "destructive",
    },
    async (input: z.infer<typeof DeleteRecipeInput>) => {
      await fitailySend(accessToken, "DELETE", `/recipes/${input.id}`);
      return jsonResult({ deleted: input.id });
    },
  );
}
