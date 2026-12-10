import { z } from "zod";

export const DateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
  .optional();

export const MealType = z.enum(["breakfast", "lunch", "dinner", "snack"]);

export const TodayNutritionInput = z.object({
  date: DateString,
});

export const MealHistoryInput = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd"),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd"),
  mealType: MealType.optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

const MacroBase = {
  foodName: z.string().min(1).max(200),
  calories: z.number().min(0).max(5000),
  protein: z.number().min(0).max(500),
  carbs: z.number().min(0).max(500),
  fat: z.number().min(0).max(500),
};

export const AddMealInput = z.object({
  mealType: MealType,
  ...MacroBase,
  servingSize: z.string().max(120).optional(),
  date: z.string().datetime().optional(),
  clientRequestId: z.string().min(1).max(128).optional(),
});

export const UpdateMealInput = z.object({
  id: z.string().min(1),
  mealType: MealType.optional(),
  foodName: z.string().min(1).max(200).optional(),
  calories: z.number().min(0).max(5000).optional(),
  protein: z.number().min(0).max(500).optional(),
  carbs: z.number().min(0).max(500).optional(),
  fat: z.number().min(0).max(500).optional(),
  servingSize: z.string().max(120).optional(),
});

export const DeleteMealInput = z.object({
  id: z.string().min(1),
});

export const FoodSearchInput = z.object({
  query: z.string().min(2).max(120),
  limit: z.number().int().min(1).max(20).optional(),
});

export const BarcodeInput = z.object({
  code: z.string().min(4).max(32),
});

const ProductNutritionFields = {
  caloriesPer100: z.number().min(0).max(1000),
  proteinPer100: z.number().min(0).max(100),
  carbsPer100: z.number().min(0).max(100),
  fatPer100: z.number().min(0).max(100),
  sugarPer100: z.number().min(0).max(100).optional(),
  fiberPer100: z.number().min(0).max(100).optional(),
  saltPer100: z.number().min(0).max(100).optional(),
  saturatedFatPer100: z.number().min(0).max(100).optional(),
  addedSugarsPer100: z.number().min(0).max(100).optional(),
  starchPer100: z.number().min(0).max(100).optional(),
  sodiumPer100: z.number().min(0).max(100000).optional(),
  vitaminAPer100: z.number().min(0).max(100000).optional(),
  vitaminEPer100: z.number().min(0).max(100000).optional(),
  vitaminKPer100: z.number().min(0).max(100000).optional(),
  vitaminCPer100: z.number().min(0).max(100000).optional(),
  phosphorusPer100: z.number().min(0).max(100000).optional(),
  ironPer100: z.number().min(0).max(100000).optional(),
  magnesiumPer100: z.number().min(0).max(100000).optional(),
  zincPer100: z.number().min(0).max(100000).optional(),
  copperPer100: z.number().min(0).max(100000).optional(),
  manganesePer100: z.number().min(0).max(100000).optional(),
  seleniumPer100: z.number().min(0).max(100000).optional(),
  caffeinePer100: z.number().min(0).max(100000).optional(),
  fruitsVegetablesLegumesPer100: z.number().min(0).max(100).optional(),
  cholinePer100: z.number().min(0).max(100000).optional(),
  servingSize: z.number().min(0).max(10000).optional(),
  servingUnit: z.string().max(40).nullable().optional(),
};

const ProductBaseUnit = z.enum(["g", "kg", "ml", "l", "szt", "łyżka", "łyżeczka", "szklanka"]);

export const ListMyProductsInput = z.object({
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).max(10000).optional(),
});

export const CreateMyProductInput = z.object({
  name: z.string().min(1).max(200),
  brand: z.string().max(120).optional(),
  barcode: z.string().max(32).optional(),
  baseUnit: ProductBaseUnit,
  ...ProductNutritionFields,
  /** "Share with community": submit the product for community-catalog review instead of keeping it private. */
  shareWithCommunity: z.boolean().optional(),
});

export const UpdateMyProductInput = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1).max(200).optional(),
    brand: z.string().max(120).nullable().optional(),
    barcode: z.string().max(32).nullable().optional(),
    baseUnit: ProductBaseUnit.optional(),
    caloriesPer100: ProductNutritionFields.caloriesPer100.optional(),
    proteinPer100: ProductNutritionFields.proteinPer100.optional(),
    carbsPer100: ProductNutritionFields.carbsPer100.optional(),
    fatPer100: ProductNutritionFields.fatPer100.optional(),
    sugarPer100: ProductNutritionFields.sugarPer100,
    fiberPer100: ProductNutritionFields.fiberPer100,
    saltPer100: ProductNutritionFields.saltPer100,
    saturatedFatPer100: ProductNutritionFields.saturatedFatPer100,
    addedSugarsPer100: ProductNutritionFields.addedSugarsPer100,
    starchPer100: ProductNutritionFields.starchPer100,
    sodiumPer100: ProductNutritionFields.sodiumPer100,
    vitaminAPer100: ProductNutritionFields.vitaminAPer100,
    vitaminEPer100: ProductNutritionFields.vitaminEPer100,
    vitaminKPer100: ProductNutritionFields.vitaminKPer100,
    vitaminCPer100: ProductNutritionFields.vitaminCPer100,
    phosphorusPer100: ProductNutritionFields.phosphorusPer100,
    ironPer100: ProductNutritionFields.ironPer100,
    magnesiumPer100: ProductNutritionFields.magnesiumPer100,
    zincPer100: ProductNutritionFields.zincPer100,
    copperPer100: ProductNutritionFields.copperPer100,
    manganesePer100: ProductNutritionFields.manganesePer100,
    seleniumPer100: ProductNutritionFields.seleniumPer100,
    caffeinePer100: ProductNutritionFields.caffeinePer100,
    fruitsVegetablesLegumesPer100: ProductNutritionFields.fruitsVegetablesLegumesPer100,
    cholinePer100: ProductNutritionFields.cholinePer100,
    servingSize: ProductNutritionFields.servingSize,
    servingUnit: ProductNutritionFields.servingUnit,
    /** "Share with community": true submits for community review, false makes the product private again. Omit to leave unchanged. */
    shareWithCommunity: z.boolean().optional(),
  })
  .refine(({ id: _id, ...changes }) => Object.keys(changes).length > 0, "Provide at least one field to update");

export const DeleteMyProductInput = z.object({ id: z.string().min(1) });

export const WaterHistoryInput = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export const LogWaterInput = z.object({
  amountMl: z.number().int().min(10).max(3000),
  date: z.string().datetime().optional(),
});

export const DeleteWaterInput = z.object({
  id: z.string().min(1),
});

export const TrainingHistoryInput = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

export const LogActivityInput = z.object({
  type: z.string().min(1).max(40),
  name: z.string().min(1).max(120),
  durationMin: z.number().int().min(1).max(1440),
  distanceKm: z.number().min(0).max(500).optional(),
  caloriesBurned: z.number().min(0).max(10000).optional(),
  date: z.string().datetime().optional(),
});

export const ProgressSummaryInput = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
});

export const MeasurementHistoryInput = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export const AddMeasurementInput = z.object({
  weight: z.number().min(0).max(500).optional(),
  bodyFat: z.number().min(0).max(100).optional(),
  muscleMass: z.number().min(0).max(300).optional(),
  date: z.string().datetime().optional(),
  notes: z.string().max(500).optional(),
});

export const AddGoalInput = z.object({
  type: z.string().min(1).max(40),
  name: z.string().min(1).max(120),
  targetValue: z.number(),
  unit: z.string().max(20).optional(),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
});

export const UpdateGoalInput = z.object({
  id: z.string().min(1),
  targetValue: z.number().optional(),
  currentValue: z.number().optional(),
  isCompleted: z.boolean().optional(),
  notes: z.string().max(500).optional(),
});

export const UpdateNutritionGoalsInput = z.object({
  dailyCaloriesGoal: z.number().int().min(500).max(15000).optional(),
  proteinGoal: z.number().min(0).max(1000).optional(),
  carbsGoal: z.number().min(0).max(1000).optional(),
  fatGoal: z.number().min(0).max(1000).optional(),
});

export const RecipeSuggestionInput = z.object({
  date: DateString,
  mealType: MealType.optional(),
  maxTimeMin: z.number().int().min(5).max(300).optional(),
  limit: z.number().int().min(1).max(10).optional(),
});

// ---------------------------------------------------------------------------
// Recipes (write + browse). Free for every account — the MCP server does not
// apply subscription limits; the backend keeps its own validation.
// ---------------------------------------------------------------------------

const RecipeIngredientInput = z.object({
  productName: z.string().min(1).max(200),
  amount: z.number().min(0).max(10000),
  unit: z.string().min(1).max(20),
  // Optional per-100 macros so the recipe carries nutrition without a product lookup.
  caloriesPer100: z.number().min(0).max(1000).optional(),
  proteinPer100: z.number().min(0).max(100).optional(),
  carbsPer100: z.number().min(0).max(100).optional(),
  fatPer100: z.number().min(0).max(100).optional(),
});

const RecipeStepInput = z.object({
  instruction: z.string().min(1).max(2000),
});

export const ListRecipesInput = z.object({
  search: z.string().min(1).max(120).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export const PublicRecipesInput = z.object({
  search: z.string().min(1).max(120).optional(),
  tags: z.array(z.string().min(1).max(40)).max(6).optional(),
  /** Per-serving calories. */
  minCalories: z.number().min(0).max(5000).optional(),
  maxCalories: z.number().min(0).max(5000).optional(),
  /** Per-serving grams. */
  minProtein: z.number().min(0).max(300).optional(),
  maxProtein: z.number().min(0).max(300).optional(),
  minCarbs: z.number().min(0).max(500).optional(),
  maxCarbs: z.number().min(0).max(500).optional(),
  minFat: z.number().min(0).max(300).optional(),
  maxFat: z.number().min(0).max(300).optional(),
  maxTotalTimeMin: z.number().int().min(1).max(1440).optional(),
  minRatingCount: z.number().int().min(0).max(1000).optional(),
  sort: z.enum(["newest", "rating", "time_asc", "calories_asc", "calories_desc", "protein_desc"]).optional(),
  page: z.number().int().min(1).max(100).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export const GetPublicRecipeInput = z.object({
  slug: z.string().min(1).max(120),
});

export const RecipeFavoriteInput = z.object({
  recipeId: z.string().min(1),
  favorite: z.boolean().optional(),
});

export const RateRecipeInput = z.object({
  recipeId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
});

export const RemainingMacrosRecipesInput = z.object({
  date: DateString,
  mealType: MealType.optional(),
  /** Overrides the day's remaining calories (e.g. from a planned meal). */
  maxCalories: z.number().min(0).max(5000).optional(),
  minProtein: z.number().min(0).max(300).optional(),
  maxTotalTimeMin: z.number().int().min(1).max(1440).optional(),
  tags: z.array(z.string().min(1).max(40)).max(4).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

export const SuggestMealInput = z.object({
  mealType: MealType,
  date: DateString,
  limit: z.number().int().min(1).max(10).optional(),
});

export const EstimateMealInput = z.object({
  description: z.string().min(3).max(1000),
  language: z.enum(["pl", "en"]).optional(),
});

// ---------------------------------------------------------------------------
// Diet plans
// ---------------------------------------------------------------------------

export const ListDietPlansInput = z.object({
  tab: z.enum(["mine", "discover"]).optional(),
  search: z.string().min(1).max(120).optional(),
  /** Only return the currently active plan. */
  activeOnly: z.boolean().optional(),
});

export const GetDietPlanInput = z.object({
  id: z.string().min(1),
  /** Max days to expand (plans can be 30+ days). */
  maxDays: z.number().int().min(1).max(60).optional(),
});

export const GenerateDietPlanInput = z.object({
  template: z.enum(["balanced", "highprotein", "lowcarb", "keto", "vegan", "vegetarian"]).optional(),
  calorieTarget: z.number().int().min(1000).max(6000).optional(),
  proteinTarget: z.number().min(0).max(500).optional(),
  carbsTarget: z.number().min(0).max(800).optional(),
  fatTarget: z.number().min(0).max(400).optional(),
  durationDays: z.number().int().min(1).max(30).optional(),
  mealCount: z.number().int().min(2).max(6).optional(),
  tastePreference: z.enum(["mixed", "sweet", "savory"]).optional(),
  cookingTimePreference: z.enum(["little", "medium", "much"]).optional(),
  breakfastPreference: z.enum(["mixed", "sweet", "savory"]).optional(),
  tags: z.array(z.string().min(1).max(40)).max(6).optional(),
  plannedStartDate: DateString,
  seed: z.number().int().min(0).max(1_000_000).optional(),
});

export const ActivateDietPlanInput = z.object({
  id: z.string().min(1),
  startDate: DateString,
});

export const ExtendDietPlanInput = z.object({
  id: z.string().min(1),
  additionalDays: z.number().int().min(1).max(30),
});

// ---------------------------------------------------------------------------
// Period stats + goals
// ---------------------------------------------------------------------------

const PeriodInput = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
});

export const NutritionStatsInput = PeriodInput;
export const ActivityStatsInput = PeriodInput;
export const MeasurementStatsInput = PeriodInput;

export const NutritionHistoryInput = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd"),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd"),
  mealType: MealType.optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export const MetricTrendInput = z.object({
  category: z.enum(["measurement", "nutrition", "workout", "hydration"]),
  metric: z.string().min(1).max(40).optional(),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd")
    .optional(),
});

export const ExerciseHistoryInput = z.object({
  exerciseId: z.string().min(1),
  months: z.number().int().min(1).max(24).optional(),
});

export const MuscleActivationInput = z.object({
  since: DateString,
});

export const ForecastInput = z.object({
  metric: z.enum([
    "weight",
    "bodyFat",
    "muscleMass",
    "waterMass",
    "boneMass",
    "activityDuration",
    "activityCalories",
    "activityDistance",
    "foodCalories",
    "foodProtein",
    "foodCarbs",
    "foodFat",
  ]),
  predictionDays: z.number().int().min(1).max(90).optional(),
});

// ---------------------------------------------------------------------------
// Fridge + shopping list
// ---------------------------------------------------------------------------

export const AddFridgeItemInput = z.object({
  name: z.string().min(1).max(120),
  quantity: z.string().min(1).max(60),
  category: z.string().min(1).max(40),
  expiryDate: DateString,
  calories: z.number().min(0).max(5000).optional(),
  protein: z.number().min(0).max(500).optional(),
  carbs: z.number().min(0).max(500).optional(),
  fat: z.number().min(0).max(500).optional(),
});

export const DeleteFridgeItemInput = z.object({
  id: z.string().min(1),
});

export const AddShoppingItemInput = z.object({
  name: z.string().min(1).max(120),
  quantity: z.string().min(1).max(60).optional(),
  category: z.string().min(1).max(40).optional(),
});

export const UpdateShoppingItemInput = z.object({
  id: z.string().min(1),
  isCompleted: z.boolean().optional(),
  name: z.string().min(1).max(120).optional(),
  quantity: z.string().min(1).max(60).optional(),
});

export const GetRecipeInput = z.object({
  id: z.string().min(1),
});

export const CreateRecipeInput = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(4000).optional(),
  prepTimeMinutes: z.number().int().min(0).max(1440),
  cookTimeMinutes: z.number().int().min(0).max(1440),
  servings: z.number().int().min(1).max(100),
  ingredients: z.array(RecipeIngredientInput).min(1).max(60),
  steps: z.array(RecipeStepInput).min(1).max(50),
  tags: z.array(z.string().min(1).max(40)).max(20).optional(),
  isPublic: z.boolean().optional(),
  sourceLanguage: z.enum(["pl", "en"]).optional(),
});

export const UpdateRecipeInput = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(4000).optional(),
  prepTimeMinutes: z.number().int().min(0).max(1440).optional(),
  cookTimeMinutes: z.number().int().min(0).max(1440).optional(),
  servings: z.number().int().min(1).max(100).optional(),
  ingredients: z.array(RecipeIngredientInput).min(1).max(60).optional(),
  steps: z.array(RecipeStepInput).min(1).max(50).optional(),
  tags: z.array(z.string().min(1).max(40)).max(20).optional(),
  isPublic: z.boolean().optional(),
});

export const DeleteRecipeInput = z.object({
  id: z.string().min(1),
});

// ---------------------------------------------------------------------------
// Exercise catalog + strength plans
// ---------------------------------------------------------------------------

export const SearchExercisesInput = z.object({
  search: z.string().min(1).max(120).optional(),
  category: z.string().min(1).max(40).optional(),
  equipment: z.string().min(1).max(60).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export const GetExerciseInput = z.object({
  id: z.string().min(1),
});

export const CreateExerciseInput = z.object({
  name: z.string().min(1).max(200),
  category: z.enum(["CHEST", "BACK", "LEGS", "SHOULDERS", "ARMS", "CORE", "FULL_BODY"]),
  muscleGroup: z.string().min(1).max(120).optional(),
  equipment: z.string().min(1).max(120).optional(),
  type: z.enum(["reps", "time", "weighted"]).optional(),
  instructions: z.string().min(1).max(4000).optional(),
  /** Copy the media of an existing exercise as a stand-in visual. */
  referenceExerciseId: z.string().min(1).optional(),
  /** Submit the new exercise to the global-catalog review queue. */
  submitForReview: z.boolean().optional(),
});

export const SetExerciseMediaInput = z.object({
  exerciseId: z.string().min(1),
  /** URL of a generated GIF/WebP. */
  gifUrl: z.string().url(),
});

export const GetExerciseMediaInput = z.object({
  exerciseId: z.string().min(1),
  /** Also return individual frames as separate image blocks. */
  includeFrames: z.boolean().optional(),
  /** Max representative frames in the contact sheet (1–24). */
  maxFrames: z.number().int().min(1).max(24).optional(),
});

export const UploadExerciseMediaInput = z.object({
  exerciseId: z.string().min(1),
  /** Base64 data URI (`data:image/gif;base64,…`) or raw base64 of the file. */
  fileBase64: z.string().min(1),
  /** Hint only — the backend detects the real format from magic bytes. */
  format: z.enum(["gif", "webp"]).optional(),
});

export const ListWorkoutPlansInput = z.object({
  limit: z.number().int().min(1).max(50).optional(),
  /** `all` (default) includes templates a training plan generated for itself. */
  origin: z.enum(["standalone", "plan_template", "all"]).optional(),
});

export const GetWorkoutPlanInput = z.object({
  id: z.string().min(1),
});

const PlanExerciseInput = z.object({
  exerciseId: z.string().min(1),
  sets: z.number().int().min(1).max(20).optional(),
  reps: z.string().min(1).max(20).optional(),
  orderIndex: z.number().int().min(0).max(200).optional(),
  dayOfWeek: z.number().int().min(1).max(7).optional(),
});

export const CreateWorkoutPlanInput = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  exercises: z.array(PlanExerciseInput).min(1).max(60),
});

export const UpdateWorkoutPlanInput = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  exercises: z.array(PlanExerciseInput).min(1).max(60).optional(),
});

export const DeleteWorkoutPlanInput = z.object({
  id: z.string().min(1),
});
