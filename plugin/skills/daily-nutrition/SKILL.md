---
name: daily-nutrition
description: Use when the user asks what they ate today, wants to log or fix a meal, log water, or check/change calorie and macro goals in Fitaily. Needs the fitaily MCP server; logging requires the nutrition:write scope.
---

# Daily nutrition

## When to use

- “What have I eaten today?”, “how many calories do I have left?”
- “Log a chicken salad for lunch”, “remove the second breakfast”, “I drank 500 ml”.
- “Set my goal to 2200 kcal and 160 g protein.”

## When not to use

- Meal ideas or a multi-day plan → `meal-planning`.
- Recipe browsing or the fridge → `recipes-and-pantry`.
- Weight/measurement questions → `body-progress`.

## Workflow — daily check-in

1. Call `get_today_nutrition` with the user's date (omit for today).
2. If the user asks for advice, call `get_profile` first (units, goals, activity level).
3. Answer with: consumed, goal, remaining, and the meal breakdown. Round kcal to 5 and
   macros to whole grams.

## Workflow — log a meal

1. Resolve the food: call `search_foods` (`query`, `limit`) for the dish or product. If the
   dish name has no match, retry with the simpler ingredient name (“scrambled eggs” →
   “egg”, “jajecznica” → “jajko”). Never invent a food id.
2. Build the entry: `mealType` (`breakfast|lunch|dinner|snack`), `foodName`, `calories`,
   `protein`, `carbs`, `fat`, optional `servingSize`.
3. **Consent depends on phrasing.** An explicit request to save (“add it to Fitaily”,
   “log this”, “zapisz”, “dodaj”) is consent: call `add_meal` without asking for permission
   again. A passive mention (“I had scrambled eggs for breakfast”) is not a save request:
   propose the entry and save only after the user agrees.
4. **Collect missing details in one message.** Ask for every missing fact at once — meal
   type, portion and fat used — and offer common defaults (2 eggs, 1 slice ≈ 40 g, butter
   vs oil vs none). Never ask one question per message.
5. **No catalog match is not a dead end.** If both searches miss, call `estimate_meal` with
   the full dish description (it consumes the user's AI quota). If that is unavailable, use
   a standard-nutrition estimate per portion, state the assumption (e.g. “1 egg ≈ 70 kcal”),
   and label the result as an estimate. A labeled estimate may be used for the entry; an
   invented catalog id or an unlabeled number may not.
6. Call `add_meal` (`useKitchen: false` when it was not their food: eaten out, shared). If the
   answer has `kitchen`, say what left the home kitchen and offer `undo_kitchen_use`.
   Generate one `clientRequestId` (UUID) per user request and reuse the
   same value on retries so a retry cannot duplicate the meal.
7. Report the created entry, flag any estimated values, and show the updated remaining
   budget.

## Workflow — meal sets and routines

- Something eaten often (“add my scrambled eggs, today with 4 eggs”): `get_meal_sets`, then
  `log_meal_set` with `changes` for this time only. No matching set: log as usual.
- “Save this as a set”: take the products from the diary or `search_foods`, then
  `create_meal_set`. Changing a saved set for good is `update_meal_set`, removing it
  `delete_meal_set` (confirm both first).
- “Every weekday I have a ham sandwich for breakfast”: `create_meal_routine` with a set
  (`setId`) or one product (`item`) and `weekdays` (1 Monday to 7 Sunday). Pause, change or
  stop it with `update_meal_routine` / `delete_meal_routine` (confirm first).

## Workflow — water and goals

- Water: `log_water` with `amountMl` (10–3000), optional ISO `date`. Undo with
  `delete_water_entry` after confirmation.
- Goals: `get_nutrition_goals`, then propose numbers and call `update_nutrition_goals`
  (`dailyCaloriesGoal` 500–15000; macros 0–1000 g) only after confirmation.

## Workflow — personal products

1. Use `get_my_products` to find a product and its id before editing or deleting it.
2. For a new product, collect its name, base unit (`g`, `ml`, etc.) and nutrition per
   100 g/ml; ask the user for missing values instead of guessing.
3. An explicit request to save the product is consent: call `create_my_product` after
   collecting only the missing details. Otherwise show the product name and changed fields
   and wait for confirmation. `update_my_product` and `delete_my_product` always need an
   explicit confirmation.
4. "Share with community": only when the user explicitly asks for it, set
   `shareWithCommunity=true` on `create_my_product` or `update_my_product` (false makes a
   product private again). The product then goes to community review
   (`approval_status: PENDING`) — never share by default.

## Tool cheat sheet

| Tool                     | Use it for                          | Key arguments                                                                                                    |
| ------------------------ | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `get_today_nutrition`    | totals + itemized meals for one day | `date` (YYYY-MM-DD)                                                                                              |
| `get_meal_history`       | entries over a range                | `from`, `to`, `mealType?`, `limit?` (≤50)                                                                        |
| `get_nutrition_goals`    | current calorie/macro goals         | —                                                                                                                |
| `update_nutrition_goals` | change goals                        | `dailyCaloriesGoal?`, `proteinGoal?`, `carbsGoal?`, `fatGoal?`                                                   |
| `search_foods`           | find a product before logging       | `query` (2–120), `limit?`                                                                                        |
| `estimate_meal`          | AI estimate for a dish/no match     | `description`, `language?` (pl/en); uses the AI quota                                                            |
| `add_meal`               | log a meal                          | `mealType`, `foodName`, `calories`, `protein`, `carbs`, `fat`, `servingSize?`, `date?` (ISO), `clientRequestId?` |
| `update_meal`            | fix an entry                        | `id` + any changed field                                                                                         |
| `delete_meal`            | remove an entry                     | `id`                                                                                                             |
| `get_meal_sets`          | saved sets and weekday routines     | —                                                                                                                |
| `log_meal_set`           | log a set, adjusted for this time   | `setId`, `mealType`, `date?` (YYYY-MM-DD), `changes?` [{`itemId`, `amount?`, `skip?`}], `clientRequestId?`     |
| `create_meal_set`        | save products eaten together        | `name`, `items` [{name, amount, unit, calories, protein, carbs, fat per 100 g/ml or serving, gramsPerUnit?}]     |
| `update_meal_set`        | change a saved set                  | `id`, `name?`, `items?` (replaces the list)                                                                      |
| `delete_meal_set`        | delete a saved set and its routines | `id`                                                                                                             |
| `create_meal_routine`    | repeat on weekdays                  | `setId` or `item`, `mealType`, `weekdays`, `addToday?`                                                           |
| `update_meal_routine`    | change or pause a routine           | `id`, `mealType?`, `weekdays?`, `paused?`, `item?`                                                               |
| `delete_meal_routine`    | stop a routine                      | `id`                                                                                                             |
| `get_water_history`      | daily water totals and entries      | `from?`, `to?` (user's today; at most 30 days), `limit?` (entries)                                               |
| `get_my_products`        | products created by the user        | `limit?`, `offset?`                                                                                              |
| `create_my_product`      | save a personal product             | name, baseUnit, calories/protein/carbs/fat per 100, optional brand/barcode/serving, `shareWithCommunity?` (only on explicit share request) |
| `update_my_product`      | edit a personal product             | `id` + changed fields; existing values are preserved, `shareWithCommunity?` toggles community sharing                        |
| `delete_my_product`      | permanently delete a personal product | `id`                                                                                                           |
| `log_water`              | add water                           | `amountMl`, `date?` (ISO)                                                                                        |
| `delete_water_entry`     | undo water                          | `id`                                                                                                             |

## Guardrails

- Macros for `add_meal` come from the user, the label/photos, `search_foods`, `estimate_meal`
  (AI, labeled) or a standard nutrition estimate that is clearly labeled as an estimate —
  never from imagination and never a fabricated catalog id.
- When details are missing, ask for all of them in one message with defaults; do not
  serialize the conversation into one question per turn.
- One meal = one entry. Do not split a dish unless the user asks.
- Use the user's timezone for “today”; write dates as `YYYY-MM-DD`.
- Deleting is destructive: quote the entry (`foodName`, kcal, meal type) before asking.
- No medical or dietetic advice; you report and log, the user decides.

## Errors

| Error                                | What to tell the user                                                                  |
| ------------------------------------ | -------------------------------------------------------------------------------------- |
| `403 Missing scope: nutrition:write` | “I can read your diary but not save to it — reconnect Fitaily and allow write access.” |
| `401`                                | “The Fitaily session expired — reconnect the integration.”                             |
| `502 Fitaily API is unreachable`     | “Fitaily is not responding right now — try again in a minute.”                         |
| `400`/validation                     | Repeat the allowed ranges instead of dumping the raw error.                            |

## Examples

**User:** “How am I doing today?”
**Assistant:** calls `get_today_nutrition`, then: “1420 / 2200 kcal, 95 g protein left. You
have breakfast (520) and lunch (650), plus one snack (250). Want a high-protein dinner idea?”

**User:** “Log 200 g Greek yogurt, 130 kcal, 20 g protein, 8 g carbs, 3 g fat.”
**Assistant:** every value is given, so the request to log is the consent: calls `add_meal`
with `mealType: "breakfast"` and a fresh `clientRequestId`, then reports the entry and the
updated remaining budget — no second “yes”.

**User:** “I had scrambled eggs with bread for breakfast.”
**Assistant:** treats it as a proposal and asks once: “How many eggs, how many slices of
bread, and what fat — butter, oil or none?” → user: “3 eggs, 1 slice, butter” → resolves
what it can with `search_foods`, falls back to labeled standard estimates if a product is
missing, then: “3 eggs + 1 slice + ~10 g butter, breakfast ≈ 420 kcal, P24 / C22 / F26
(eggs estimated). Add it?” → after “yes”: `add_meal`.
