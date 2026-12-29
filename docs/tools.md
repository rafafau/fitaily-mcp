# Tool reference

All 101 tools exposed by Fitaily MCP, grouped the same way as the source in
`src/tools/`. The table is the single source of truth for tool names: the
`docs/tools.md` test fails when a tool is added or renamed without updating
this file.

**Kind** — `read` never mutates data; `write` creates or updates; `destructive`
deletes or replaces existing data. An explicit “add/log/save this” request is consent:
the assistant asks only for missing details and then calls the tool. Passive mentions,
edits, deletes and replacements are confirmed in the chat before the tool runs.

**Scopes** — `nutrition:*` covers meals, water, foods, recipes, diet plans,
pantry and profile; `training:*` covers activities, workout templates, the
exercise catalog and strength stats; `progress:*` covers measurements, goals,
aggregates and forecasts; `analytics:read` covers analytics; `dashboards:*`
covers private dashboard access.

## Conventions

- Dates are `YYYY-MM-DD` in the user's timezone. Ranges are inclusive except
  `GET /nutrition`, which is half-open (the tool compensates).
- `log_activity` takes minutes and converts to seconds; water is in
  milliliters; weight is in kilograms; macros are grams.
- List tools accept `limit` and usually default to a small page; use
  pagination fields instead of asking for hundreds of rows.
- Write tools return the created/updated id so a follow-up call does not have
  to guess.
- Agent memory has two categories: `preference` and `context`. Saving the same
  key updates its value; users can list and delete their entries. Only the
  authenticated owner can access them. Saves happen only when the user explicitly asks;
  deletes are confirmed in the chat like other destructive mutations.
- Every result is a JSON object returned twice: as `content[0].text` (the wire
  format for text-only clients) and as `structuredContent` for clients that
  parse tool output. All tools share one `outputSchema` (`type: object`)
  because each returns its own trimmed projection.
- Errors surface as tool error text; upstream failures are normalized to a short message
  (unreachable, unauthorized, backend error) and the backend response body is never
  forwarded to the model.

## Nutrition

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `get_today_nutrition` | Daily nutrition: consumed calories/macros, goals, remaining budget AND the itemized meal list. Defaults to today. | `nutrition:read` | read |
| `get_meal_history` | Meal entries over a date range, optionally filtered by meal type. | `nutrition:read` | read |
| `get_nutrition_goals` | Current daily calorie and macro goals. | `nutrition:read` | read |
| `suggest_meal` | What to eat next for a given meal type: the backend splits the remaining daily budget across meals and ranks candidates from the user's history, recipes and products. Returns projected macros and a match score; falls back to recipes when nothing fits. | `nutrition:read` | read |
| `estimate_meal` | READ: AI nutrition estimate from a free-text meal description, for mixed dishes or when `search_foods` has no match. Returns per-item and total kcal/macros. It is an estimate, not catalog data, and consumes the user's AI analysis quota. | `nutrition:read` | read |
| `update_nutrition_goals` | WRITE: change daily calorie/macro goals. Confirm the new numbers with the user first. | `nutrition:write` | write |
| `add_meal` | WRITE: log a meal. An explicit add/log/save request is consent — call it without asking again. A passive mention of what was eaten is a proposal, not a save request. Ask for all missing details in one message. Macros come from `search_foods`, `estimate_meal`, the user, or a clearly labeled standard-nutrition estimate when the catalog has no match; never invent a food id. clientRequestId: generate once per user request (uuid) and reuse it if you retry, so a retry never duplicates the meal. | `nutrition:write` | write |
| `update_meal` | WRITE: edit a logged meal by id (from get_today_nutrition/get_meal_history). Confirm with the user first. | `nutrition:write` | write |
| `delete_meal` | WRITE: delete a logged meal by id. Confirm with the user first. | `nutrition:write` | destructive |

## Meal sets and routines

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `get_meal_sets` | The user's meal sets (named groups of products with default amounts) and weekday routines. Item macros are per 100 g/ml, or per serving. | `nutrition:read` | read |
| `log_meal_set` | WRITE: add a saved set to the diary, one entry per product. `changes` adjusts or skips products for this time only; the saved set stays as it is. An explicit request to log it is consent. `clientRequestId` makes a retry safe. | `nutrition:write` | write |
| `create_meal_set` | WRITE: save products the user often eats together as a set. | `nutrition:write` | write |
| `update_meal_set` | WRITE: permanently change a saved set's name or products (`items` replaces the whole list). Confirm with the user first. | `nutrition:write` | write |
| `delete_meal_set` | WRITE: delete a saved set for good, with the routines that use it; diary entries stay. Confirm with the user first. | `nutrition:write` | destructive |
| `create_meal_routine` | WRITE: add a set or one product to a meal automatically on chosen weekdays (ISO 1-7); by default also today when it is one of them. | `nutrition:write` | write |
| `update_meal_routine` | WRITE: change a routine's meal, weekdays or product, or pause and resume it. Confirm with the user first. | `nutrition:write` | write |
| `delete_meal_routine` | WRITE: stop a routine for good; entries already added stay. Confirm with the user first. | `nutrition:write` | destructive |

## Foods

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `search_foods` | Search the food catalog by name (per-100g macros, servings). Call this before add_meal when the user names a product instead of giving macros. If a dish name misses, retry with the simpler ingredient; no match does not block logging — call `estimate_meal` or estimate and label it. | `nutrition:read` | read |
| `get_food_by_barcode` | Look up a product by barcode (per-100g macros). | `nutrition:read` | read |
| `get_my_products` | List products created by the user, including per-100g/ml nutrition and share_with_community/approval_status; use ids from this list for edits or deletion. | `nutrition:read` | read |
| `create_my_product` | WRITE: save a product to the user's private catalog. Nutrition values are per 100 g or ml; an explicit add request is consent, otherwise confirm the details first. Set shareWithCommunity=true only when the user explicitly asks to share with the community — the product is then submitted for review (approval_status PENDING) instead of staying private. | `nutrition:write` | write |
| `update_my_product` | WRITE: edit a product created by the user by id. Only changed fields are needed; existing details are preserved. Confirm first. shareWithCommunity=true submits the product to the community catalog for review, false makes it private again; omit it to leave sharing unchanged. | `nutrition:write` | write |
| `delete_my_product` | WRITE: permanently delete a product created by the user. Confirm its name before deleting. | `nutrition:write` | destructive |

## Water

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `get_water_history` | Daily water totals and the entries behind them (up to 30 days). | `nutrition:read` | read |
| `log_water` | WRITE: log water intake in milliliters. Confirm with the user first. | `nutrition:write` | write |
| `delete_water_entry` | WRITE: delete a water entry by id. Confirm with the user first. | `nutrition:write` | destructive |

## Recipes

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `get_recipe_suggestions` | Recipe ideas ranked for the day's remaining calories (same discovery as the app). Filter by meal type and max prep time. | `nutrition:read` | read |
| `get_my_recipes` | The user's own saved recipes (id, name, times, servings). | `nutrition:read` | read |
| `search_public_recipes` | Browse the public Fitaily recipe catalog (~300 recipes) with full filters. Search matches the dish name, description AND ingredient names (so 'chicken' finds recipes using chicken). Nutrition filters are per serving. Use sort=protein_desc or calories_asc for macro-targeted picks. Tag coverage is uneven — call get_recipe_tags first to see which tags exist and how many recipes each has. Most public recipes have no ratings yet, so minRatingCount>0 and sort=rating usually return little. | `nutrition:read` | read |
| `get_recipe_tags` | Public recipe tag catalog with recipe counts. Use it before filtering by tags — many diet tags (keto, vegan, dairy-free) cover only a handful of recipes, while high-protein/vegetarian/gluten-free are broad. | `nutrition:read` | read |
| `get_recipe` | Full recipe — by id for saved recipes (from get_my_recipes) or by slug for the public catalog (from search_public_recipes): ingredients with amounts, numbered steps, per-serving macros and tags. | `nutrition:read` | read |
| `get_favorite_recipes` | Recipes the user marked as favorites. | `nutrition:read` | read |
| `favorite_recipe` | WRITE: add or remove a recipe from favorites. Set favorite=false to remove (defaults to true). Confirm with the user first. | `nutrition:write` | write |
| `rate_recipe` | WRITE: rate a public recipe 1–5 stars (updates an existing rating). You cannot rate your own recipes. Confirm with the user first. | `nutrition:write` | write |
| `create_recipe` | WRITE: save a recipe to the user's library. An explicit create request is consent, otherwise confirm the whole recipe first. Ingredients need amount+unit; include per-100g macros when you know them so the app can compute nutrition. | `nutrition:write` | write |
| `update_recipe` | WRITE: edit a recipe by id. Send only the fields that change; ingredients/steps replace the whole list. Confirm with the user first. | `nutrition:write` | write |
| `delete_recipe` | WRITE: delete a recipe from the user's library. Confirm with the user first. | `nutrition:write` | destructive |

## Diet plans

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `get_diet_plans` | The user's diet plans (or public templates with tab=discover). Returns headline targets only — call get_diet_plan for the day-by-day meals. | `nutrition:read` | read |
| `get_diet_plan` | Full diet plan by id: day-by-day meals with per-meal and per-day macro totals. Use maxDays to keep long plans readable. | `nutrition:read` | read |
| `generate_diet_plan` | WRITE: generate a new diet plan and make it the active one (replaces the previous plan). Needs at least 3 recipes in the library or the public catalog — the catalog alone is enough. Templates: balanced, highprotein, lowcarb, keto, vegan, vegetarian. Confirm targets with the user first. | `nutrition:write` | destructive |
| `activate_diet_plan` | WRITE: make an existing diet plan the active one, optionally from a given start date. Confirm with the user first. | `nutrition:write` | write |
| `extend_diet_plan` | WRITE: extend a diet plan by N more days (reuses the plan's template and targets). Confirm with the user first. | `nutrition:write` | write |

## Training

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `get_training_history` | Recent activities and strength workouts (type, date, distance, duration). No per-second GPS. | `training:read` | read |
| `get_training_plan` | Planned training sessions (multi-sport plans and strength templates). | `training:read` | read |
| `log_activity` | WRITE: log a simple cardio/manual activity (run, ride, walk). Confirm with the user first. Strength sessions cannot be created here — one active session per user plus set structure don't fit chat. | `training:write` | write |
| `get_workout_plans` | Saved workout templates (name, description, origin, exercises). A template generated by a training plan has origin PLAN_TEMPLATE and is not shown in the app's workout library; pass origin=standalone to list only the user's own templates. | `training:read` | read |
| `get_workout_plan` | One workout template by id, with exercises and their sets/reps. | `training:read` | read |
| `create_workout_plan` | WRITE: create a workout template. Confirm the whole template with the user first. exerciseId values must come from search_exercises — never invent them. reps is a free string (e.g. "8-12"). | `training:write` | write |
| `update_workout_plan` | WRITE: update a strength plan. Send only changed fields; `exercises` replaces the whole list. Confirm with the user first. | `training:write` | write |
| `delete_workout_plan` | WRITE: delete a strength plan template. Confirm with the user first. | `training:write` | destructive |

## Exercise catalog

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `search_exercises` | Search the Fitaily exercise catalog (name, category, equipment). Returns exerciseId values and preview media (gif/thumbnail/video) used when building a workout plan. Call this before create_workout_plan. | `training:read` | read |
| `get_exercise` | Single exercise by id (category, muscle group, equipment, type, preview media). Use `media.gifUrl` to show the movement. | `training:read` | read |
| `create_exercise` | WRITE: create a custom exercise for the current user. Confirm name/category/instructions first unless the user explicitly asked to add it. Use `referenceExerciseId` to copy a preview GIF, `submitForReview` to propose it for the global catalog. | `training:write` | write |
| `set_exercise_media` | WRITE: attach a generated GIF/WebP (by URL) to one of the user's own exercises, replacing its current animation (previous media cannot be restored). Generate the animation first, then call this. Confirm first when the exercise already has media. | `training:write` | destructive |
| `get_exercise_media` | Read an exercise's animation: public GIF URL, metadata, and a PNG contact sheet as MCP image content. `includeFrames` also returns individual frames. | `training:read` | read |
| `upload_exercise_media` | WRITE: upload a generated GIF/WebP file (base64 data URI) to one of the user's own exercises, replacing its current animation (previous media cannot be restored); validates, stores, thumbnails, assigns URLs and returns metadata in one call. Confirm first when the exercise already has media. | `training:write` | destructive |

## Strength stats

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `get_personal_records` | All current personal records (1RM, max weight, max reps, max volume, best time) with the previous value so you can show the delta. | `training:read` | read |
| `get_exercise_history` | Completed sets of one exercise over the last N months (default 12, max 24), newest first — use it to judge progression before recommending loads. | `training:read` | read |
| `get_muscle_activation` | Completed sets per exercise since a date (default 30 days), for balance analysis: which muscles were trained and which were neglected. | `training:read` | read |

## Progress

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `get_progress_summary` | Weight trend and latest measurement. Defaults to the last 30 days. | `progress:read` | read |
| `get_measurement_history` | Body measurements (weight, body fat, muscle, circumferences) over a range. | `progress:read` | read |
| `get_goals` | User goals with current vs target values. | `progress:read` | read |
| `add_measurement` | WRITE: log a body measurement (weight and/or composition), including a whole body composition report in one call. Confirm with the user first. | `progress:write` | write |
| `add_goal` | WRITE: create a goal (weight, workouts, custom). Confirm with the user first. | `progress:write` | write |
| `update_goal` | WRITE: update a goal (values, completion). Confirm with the user first. | `progress:write` | write |

## Stats

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `get_nutrition_stats` | Nutrition aggregates over a period: totals, daily averages, entries per meal type and how many days hit the calorie goal. Defaults to the last 30 days. | `nutrition:read` | read |
| `get_activity_stats` | Activity aggregates over a period: total duration, calories burned, distance and a per-type breakdown. Defaults to the last 30 days. | `training:read` | read |
| `get_measurement_stats` | Body measurement aggregates over a period: min/max/average/first/latest for weight, body fat, muscle mass and BMI. Defaults to the last 30 days. | `progress:read` | read |
| `get_goal_progress` | Progress of every active goal (weight, workouts, custom): current vs target, percent complete and whether it is on track. Nutrition goals are excluded — use get_nutrition_goals. | `progress:read` | read |
| `query_nutrition_history` | Meals aggregated by product over a period: how many times it was eaten and the average calories/macros per occurrence. Answers 'what do I eat most often' without listing every entry. | `nutrition:read` | read |
| `get_metric_trend` | Daily series for one metric. With category+metric (measurements, nutrition, workouts, hydration) returns points, delta and start/end values — ideal for a trend summary or a chart (progress:read). With metricId (an analytics metric id from get_available_metrics) returns the series with period/freshness metadata (analytics:read). To compare two periods, call twice with different from/to. | `progress:read` | read |
| `get_forecast` | TimesFM time-series forecast for one metric (weight, lean mass, body fat, muscle, activity, food macros). Returns daily points with confidence bands. Needs enough history (metric-specific minimum) and is limited to 60 requests/minute; results are cached for 6h. Use it only when the user asks about the future (e.g. 'when will I reach my target weight'), not for current values. | `progress:read` | read |

## Profile

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `get_profile` | The user's profile: latest weight, height, age, sex, units, language, activity level, weight direction, target weight and current daily goals. Read this before giving calorie or macro advice. | `nutrition:read` | read |
| `get_coach_plan` | The adaptive coach plan: goal, phase, target weekly rate, current calorie target, macro strategy, protein per kg and the effective daily goals. Returns active=false when the user never enabled the coach. | `nutrition:read` | read |
| `get_dashboard_summary` | One-shot overview for an opening answer: today's calories, workouts completed this week, latest weight and personal records set this month. | `nutrition:read` | read |

## Fridge & shopping list

Logging food (`add_meal`, `log_meal_set`, routines) also takes it from the home kitchen; `useKitchen: false` skips that.

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `get_fridge` | Everything at home (fridge, pantry, freezer) with quantities, expiry dates and running-low marks. | `nutrition:read` | read |
| `add_fridge_item` | WRITE: add an item to the fridge. Confirm with the user first. Category is a short label such as dairy, produce, meat, pantry. | `nutrition:write` | write |
| `delete_fridge_item` | WRITE: remove an item from the fridge by id. Confirm with the user first. | `nutrition:write` | destructive |
| `get_shopping_list` | The current shopping list with item names, quantities, categories and completion state. | `nutrition:read` | read |
| `add_shopping_item` | WRITE: add one item to the shopping list (creates the list when missing). Confirm with the user first. | `nutrition:write` | write |
| `update_shopping_item` | WRITE: tick an item off (which also puts it in the home kitchen) or edit its name/quantity. | `nutrition:write` | destructive |
| `update_fridge_item` | WRITE: correct what is at home: quantity, almost out or none left, place, expiry date, staple. | `nutrition:write` | destructive |
| `waste_fridge_item` | WRITE: record that an item was thrown away; it counts in the waste summary. | `nutrition:write` | destructive |
| `get_kitchen_suggestions` | Staples that are out or running low, and how much food was thrown away in the last 30 days. | `nutrition:read` | read |
| `get_cook_ideas` | The user's recipes that use what is at home, what expires soon first. | `nutrition:read` | read |
| `mark_recipe_cooked` | WRITE: a recipe cooked for several meals; the dish appears at home with its servings. | `nutrition:write` | write |
| `get_week_shopping_list` | What the diet plan and routines need for the coming days and is not at home. Adds nothing. | `nutrition:read` | read |
| `undo_kitchen_use` | WRITE: give back what logged meals took from the kitchen, or reverse cooking or throwing away. | `nutrition:write` | destructive |
| `match_kitchen_product` | WRITE: remember which kitchen item a food comes from. | `nutrition:write` | write |
| `set_kitchen_auto_deduct` | WRITE: turn taking logged food out of the kitchen on or off. | `nutrition:write` | destructive |

## Analytics

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `get_available_metrics` | Lists available analytics metric IDs, units and supported aggregations. | `analytics:read` | read |
| `get_available_dimensions` | Lists supported time dimensions. | `analytics:read` | read |
| `get_correlations` | Returns Pearson correlation over paired observations. It does not imply causation. | `analytics:read` | read |

## Dashboards

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `create_dashboard` | WRITE: creates a private versioned dashboard configuration. Requires `clientRequestId` (1–128 chars); reuse it for retries, and reusing it with different content returns a conflict. | `dashboards:write` | write |
| `get_dashboard_data` | Returns a dashboard's configuration and resolved widget data. For today's headline numbers use get_dashboard_summary instead. | `dashboards:read` | read |
| `list_dashboards` | Lists dashboards owned by the authenticated user. | `dashboards:read` | read |
| `update_dashboard` | WRITE: updates a dashboard and requires `expectedVersion`; stale versions return a conflict instead of overwriting newer edits. | `dashboards:write` | write |
| `delete_dashboard` | DESTRUCTIVE: permanently deletes a dashboard after user confirmation. | `dashboards:write` | destructive |

## Agent memory

| Tool | What it does | Scope | Kind |
|---|---|---|---|
| `list_agent_memory` | Lists the authenticated user's saved preferences and context. | `agent:read` | read |
| `save_agent_memory` | WRITE: save or update a preference/context only when the user explicitly asks. Values are limited to 500 characters. | `agent:write` | write |
| `delete_agent_memory` | DESTRUCTIVE: permanently deletes one saved memory item by id after user confirmation. | `agent:write` | destructive |
