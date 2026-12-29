import { z } from "zod";

/** Required yyyy-MM-dd calendar date (validates real calendar dates, not just shape). */
export const IsoDate = z.iso.date({ message: "Use yyyy-MM-dd" });
/** Optional yyyy-MM-dd calendar date. */
export const IsoDateOptional = IsoDate.optional();

/** When something happened: a calendar day, or a date and time with or without an offset. */
const DateOrDateTime = z.union([z.iso.datetime({ offset: true }), z.iso.date()]);
const WhenLogged = DateOrDateTime.optional().describe("yyyy-MM-dd or an ISO date and time. Defaults to now.");

/** Input for tools that take no arguments. */
export const EmptyInput = z.object({});

export const MealType = z.enum(["breakfast", "lunch", "dinner", "snack"]);

export const TodayNutritionInput = z.object({
  date: IsoDateOptional,
});

export const MealHistoryInput = z.object({
  from: IsoDate,
  to: IsoDate,
  mealType: MealType.optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

const MacroShape = {
  foodName: z.string().min(1).max(200),
  calories: z.number().min(0).max(5000),
  protein: z.number().min(0).max(500),
  carbs: z.number().min(0).max(500),
  fat: z.number().min(0).max(500),
};

const UseKitchen = z
  .boolean()
  .optional()
  .describe("Default true. false when the food did not come from their kitchen: eaten out, at a friend's, shared");

export const AddMealInput = z.object({
  mealType: MealType,
  ...MacroShape,
  servingSize: z.string().max(120).optional(),
  date: WhenLogged,
  clientRequestId: z.string().min(1).max(128).optional(),
  useKitchen: UseKitchen,
});

export const UpdateMealInput = z
  .object({
    id: z.string().min(1),
    mealType: MealType.optional(),
    servingSize: z.string().max(120).optional(),
  })
  .extend(z.object(MacroShape).partial().shape);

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
    /** "Share with community": true submits for community review, false makes the product private again. Omit to leave unchanged. */
    shareWithCommunity: z.boolean().optional(),
  })
  .extend(z.object(ProductNutritionFields).partial().shape)
  .refine(({ id: _id, ...changes }) => Object.keys(changes).length > 0, "Provide at least one field to update");

export const DeleteMyProductInput = z.object({ id: z.string().min(1) });

export const WaterHistoryInput = z.object({
  from: IsoDateOptional,
  to: IsoDateOptional,
  limit: z.number().int().min(1).max(50).optional(),
});

export const LogWaterInput = z.object({
  amountMl: z.number().int().min(10).max(3000),
  date: WhenLogged,
  localDate: z.iso
    .date()
    .describe(
      "The user's own calendar day (YYYY-MM-DD, their timezone) for this drink. Send it whenever you know it, so a drink around midnight is filed under the right day.",
    )
    .optional(),
});

export const DeleteWaterInput = z.object({
  id: z.string().min(1),
});

export const TrainingHistoryInput = z.object({
  from: IsoDateOptional,
  to: IsoDateOptional,
  limit: z.number().int().min(1).max(20).optional(),
});

export const LogActivityInput = z.object({
  type: z.string().min(1).max(40),
  name: z.string().min(1).max(120),
  durationMin: z.number().int().min(1).max(1440),
  distanceKm: z.number().min(0).max(500).optional(),
  caloriesBurned: z.number().min(0).max(10000).optional(),
  date: WhenLogged,
});

export const ProgressSummaryInput = z.object({
  from: IsoDateOptional,
  to: IsoDateOptional,
});

export const MeasurementHistoryInput = z.object({
  from: IsoDateOptional,
  to: IsoDateOptional,
  limit: z.number().int().min(1).max(100).optional(),
});

// Ranges are left to the API, which validates them in the unit it was sent.
const Amount = z.number().min(0).optional();
const Signed = z.number().optional();
const Whole = z.number().int().min(0).optional();

const SegmentInput = z.object({ kg: Amount, percent: Amount }).strict().optional();
const SegmentsInput = z
  .object({
    leftArm: SegmentInput,
    rightArm: SegmentInput,
    trunk: SegmentInput,
    leftLeg: SegmentInput,
    rightLeg: SegmentInput,
  })
  .strict()
  .optional();

export const AddMeasurementInput = z.object({
  date: DateOrDateTime.optional().describe(
    "When it was measured. From a report use the printed test date and time with the user's UTC offset, e.g. 2026-03-02T07:40:00+01:00. Date only if no time is known. Defaults to now.",
  ),
  unit: z.enum(["kg", "lbs"]).optional().describe("Unit of every mass below, percentages not affected. Default kg."),
  weight: z.number().min(0).max(500).optional(),
  bodyFat: z.number().min(0).max(100).optional().describe("Percent body fat (PBF)."),
  bodyFatKg: Amount.describe("Body fat mass."),
  muscleMassKg: Amount.describe("Skeletal muscle mass (SMM), a mass, not a percentage."),
  fatFreeMassKg: Amount.describe("Fat-free mass."),
  waterKg: Amount.describe("Total body water (litres count as kg)."),
  proteinKg: Amount,
  mineralsKg: Amount,
  bmi: Amount,
  visceralFatLevel: Amount,
  whr: Amount.describe("Waist-hip ratio."),
  smi: Amount.describe("Skeletal muscle index, kg/m2."),
  bmrKcal: Whole.describe("Basal metabolic rate."),
  recommendedCalories: Whole,
  inBodyScore: Whole,
  phaseAngle: Amount.describe("Whole body phase angle, degrees."),
  obesityDegree: Amount.describe("Obesity degree, percent."),
  targetWeightKg: Amount.describe("Target weight."),
  fatControlKg: Signed.describe("Fat control, signed: -5 means lose 5."),
  muscleControlKg: Signed.describe("Muscle control, signed."),
  segmentalAnalysis: z
    .object({
      muscle: SegmentsInput.describe("Segmental lean analysis."),
      fat: SegmentsInput.describe("Segmental fat analysis."),
    })
    .strict()
    .optional()
    .describe("Per limb and trunk. Left and right are the person's own sides."),
  source: z.string().max(64).optional().describe('Where it came from, e.g. "inbody".'),
  deviceModel: z.string().max(120).optional().describe('e.g. "InBody 270S".'),
  notes: z.string().max(500).optional(),
});

export const AddGoalInput = z.object({
  type: z.string().min(1).max(40),
  name: z.string().min(1).max(120),
  targetValue: z.number(),
  unit: z.string().max(20).optional(),
  targetDate: IsoDateOptional,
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

// ---------------------------------------------------------------------------
// Meal sets (named products with default amounts) and weekday routines.
// Limits mirror the backend.
// ---------------------------------------------------------------------------

const PerUnit = z.number().min(0).max(10000);

const MealSetItemInput = z.object({
  id: z.string().min(1).max(64).optional(),
  name: z.string().min(1).max(200),
  amount: z.number().positive().max(100000),
  unit: z.enum(["g", "ml", "piece", "serving"]),
  gramsPerUnit: z.number().positive().max(10000).nullish().describe("Grams in one piece; required for unit piece"),
  calories: PerUnit.describe("Per 100 g/ml (also for pieces), or per serving"),
  protein: PerUnit,
  carbs: PerUnit,
  fat: PerUnit,
  productBarcode: z.string().max(64).nullish(),
  recipeId: z.string().max(64).nullish(),
  countsAsWater: z.boolean().optional(),
});

const SetName = z.string().min(1).max(100);
const SetItems = z.array(MealSetItemInput).min(1).max(50);
const Weekdays = z.array(z.number().int().min(1).max(7)).min(1).max(7).describe("ISO days: 1 Monday to 7 Sunday");

export const LogMealSetInput = z.object({
  setId: z.string().min(1),
  mealType: MealType,
  date: IsoDateOptional,
  changes: z
    .array(
      z.object({
        itemId: z.string().min(1),
        amount: z.number().positive().max(100000).optional().describe("In the item's unit"),
        skip: z.boolean().optional(),
      }),
    )
    .max(50)
    .optional()
    .describe("Only for this time; the saved set stays as it is"),
  clientRequestId: z.string().min(1).max(64).optional(),
  useKitchen: UseKitchen,
});

export const CreateMealSetInput = z.object({
  name: SetName,
  items: SetItems,
});

export const UpdateMealSetInput = z.object({
  id: z.string().min(1),
  name: SetName.optional(),
  items: SetItems.optional().describe("Replaces the whole list; resend the items you keep, with their id"),
});

export const CreateMealRoutineInput = z.object({
  setId: z.string().min(1).optional(),
  item: MealSetItemInput.optional().describe("A single product, instead of setId"),
  mealType: MealType,
  weekdays: Weekdays,
  addToday: z.boolean().optional().describe("Also add it to today when today is one of the days (default true)"),
});

export const UpdateMealRoutineInput = z.object({
  id: z.string().min(1),
  mealType: MealType.optional(),
  weekdays: Weekdays.optional(),
  paused: z.boolean().optional(),
  item: MealSetItemInput.optional().describe("Only for a single product routine"),
});

export const MealSetIdInput = z.object({
  id: z.string().min(1),
});

export const MealRoutineIdInput = z.object({
  id: z.string().min(1),
});

export const RecipeSuggestionInput = z.object({
  date: IsoDateOptional,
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

export const RecipeFavoriteInput = z.object({
  recipeId: z.string().min(1),
  favorite: z.boolean().optional(),
});

export const RateRecipeInput = z.object({
  recipeId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
});

export const SuggestMealInput = z.object({
  mealType: MealType,
  date: IsoDateOptional,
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
  plannedStartDate: IsoDateOptional,
  seed: z.number().int().min(0).max(1_000_000).optional(),
});

export const ActivateDietPlanInput = z.object({
  id: z.string().min(1),
  startDate: IsoDateOptional,
});

export const ExtendDietPlanInput = z.object({
  id: z.string().min(1),
  additionalDays: z.number().int().min(1).max(30),
});

// ---------------------------------------------------------------------------
// Period stats + goals
// ---------------------------------------------------------------------------

const PeriodInput = z.object({
  from: IsoDateOptional,
  to: IsoDateOptional,
});

export const NutritionStatsInput = PeriodInput;
export const ActivityStatsInput = PeriodInput;
export const MeasurementStatsInput = PeriodInput;

export const NutritionHistoryInput = z.object({
  from: IsoDate,
  to: IsoDate,
  mealType: MealType.optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export const MetricTrendInput = z.object({
  category: z.enum(["measurement", "nutrition", "workout", "hydration"]).optional(),
  metric: z.string().min(1).max(40).optional(),
  /** Analytics metric id from get_available_metrics (e.g. "nutrition.calories"); takes precedence over category/metric and needs analytics:read. */
  metricId: z.string().min(1).max(80).optional(),
  from: IsoDateOptional,
  to: IsoDateOptional,
});

export const ExerciseHistoryInput = z.object({
  exerciseId: z.string().min(1),
  months: z.number().int().min(1).max(24).optional(),
});

export const MuscleActivationInput = z.object({
  since: IsoDateOptional,
});

export const ForecastInput = z.object({
  metric: z.enum([
    "weight",
    "leanMass",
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

const StockFields = {
  place: z.enum(["fridge", "pantry", "freezer"]).optional(),
  level: z.enum(["plenty", "low", "out"]).nullable().optional().describe("For things nobody counts: oil, flour"),
  staple: z.boolean().optional().describe("Always worth having at home"),
  minAmount: z.number().min(0).max(100000).nullable().optional().describe("Running low below this, in the item's unit"),
};

export const AddFridgeItemInput = z.object({
  ...StockFields,
  name: z.string().min(1).max(120),
  quantity: z.string().min(1).max(60),
  category: z.string().min(1).max(40),
  expiryDate: IsoDateOptional,
  calories: z.number().min(0).max(5000).optional(),
  protein: z.number().min(0).max(500).optional(),
  carbs: z.number().min(0).max(500).optional(),
  fat: z.number().min(0).max(500).optional(),
});

export const UpdateFridgeItemInput = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120).optional(),
  quantity: z.string().min(1).max(60).optional().describe('For example "6", "500 g", "1 l"'),
  category: z.string().min(1).max(40).optional(),
  expiryDate: IsoDateOptional,
  ...StockFields,
});

export const UndoKitchenInput = z
  .object({
    mealIds: z.array(z.string().min(1)).min(1).max(50).optional().describe("Ids of the logged meals"),
    groupId: z.string().min(1).optional().describe("From mark_recipe_cooked or waste_fridge_item"),
  })
  .refine((v) => v.mealIds !== undefined || v.groupId !== undefined, "Provide mealIds or groupId");

export const MatchKitchenInput = z.object({
  foodName: z.string().min(1).max(200),
  productBarcode: z.string().max(64).optional(),
  itemId: z.string().min(1).max(64).nullable().describe("The kitchen item it comes from; null = never take it"),
  mealId: z.string().max(64).optional().describe("The meal to take it for now"),
});

export const CookedInput = z.object({
  recipeId: z.string().min(1).max(64),
  servings: z.number().positive().max(100).optional().describe("Servings cooked; default the recipe's"),
  portionWord: z.string().max(20).optional().describe('The word for servings in the user\'s language, e.g. "portions"'),
});

export const WeekListInput = z.object({
  from: IsoDateOptional,
  days: z.number().int().min(1).max(14).optional().describe("Default 7"),
  pieceWord: z.string().max(12).optional().describe('The word for pieces in the user\'s language, e.g. "pcs"'),
});

export const AutoDeductInput = z.object({ autoDeduct: z.boolean() });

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

export const GetRecipeInput = z
  .object({
    /** Saved/my recipe id (from get_my_recipes). */
    id: z.string().min(1).optional(),
    /** Public catalog slug (from search_public_recipes). */
    slug: z.string().min(1).max(120).optional(),
  })
  .refine((v) => v.id !== undefined || v.slug !== undefined, "Provide id (saved recipe) or slug (public recipe)");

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

export const UpdateRecipeInput = z
  .object({ id: z.string().min(1) })
  .extend(CreateRecipeInput.omit({ sourceLanguage: true }).partial().shape);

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

export const UpdateWorkoutPlanInput = z
  .object({ id: z.string().min(1) })
  .extend(CreateWorkoutPlanInput.partial().shape);

export const DeleteWorkoutPlanInput = z.object({
  id: z.string().min(1),
});
