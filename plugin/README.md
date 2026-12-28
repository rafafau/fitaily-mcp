# Fitaily plugin

Agent skills that teach an MCP client **how to use the Fitaily tools** instead of
guessing among 80 endpoints. Each skill is a self-contained `SKILL.md` with a workflow,
a tool cheat sheet, guardrails and error handling.

They are plain [Agent Skills](https://code.claude.com/docs/en/skills) — no build step, no
runtime dependency. The server does not need them; they improve tool selection and make
write confirmations explicit.

## Skills

| Skill                                             | Use it for                                                      | Scopes                       |
| ------------------------------------------------- | --------------------------------------------------------------- | ---------------------------- |
| [daily-nutrition](skills/daily-nutrition/SKILL.md)       | “what did I eat today”, log/fix meals and water, change goals   | nutrition:read/write         |
| [meal-planning](skills/meal-planning/SKILL.md)           | what to eat next, remaining macros, generate/extend a diet plan | nutrition:read/write         |
| [recipes-and-pantry](skills/recipes-and-pantry/SKILL.md) | browse and save recipes, fridge, shopping list                  | nutrition:read/write         |
| [training-review](skills/training-review/SKILL.md)       | weekly review, activity stats, personal records, muscle balance | training:read, nutrition:read |
| [training-setup](skills/training-setup/SKILL.md)         | log cardio, create/update/delete a strength template            | training:read/write          |
| [body-progress](skills/body-progress/SKILL.md)           | weight and measurements, goals, trends, forecast                | progress:read/write, nutrition:read |

## What the tools can do in your name

Read-only access only looks at your data. With read-and-write access the server's tools can:

- **Delete** meals, meal sets and meal routines, water entries, recipes, your own food
  products, fridge items, workout plans, dashboards and saved agent notes. The assistant
  cannot restore a deleted item.
- **Change and overwrite** meals, meal sets and routines, goals, calorie and macro targets,
  recipes, products, the shopping list, the fridge (including marking food as thrown away
  and undoing what logged meals took from it), workout plans, the active diet plan,
  dashboards, saved agent notes, the setting that takes logged food out of the fridge, and
  exercise animations (the previous animation cannot be restored).
- **Publish** to other Fitaily users: a recipe saved as public, a food product shared with
  the community or an exercise submitted to the shared catalog is reviewed by moderators
  and then becomes visible to everyone, and a rating of a public recipe counts toward its
  public score.
- **Add** new entries such as meals, water, measurements, workouts and diet plans,
  including routines that add a meal to your diary automatically on chosen weekdays.

Nothing here sends messages or emails, makes payments or changes who can access your
account.

## Connect

The plugin adds the remote server `https://mcp.fitaily.com/mcp`. On first use, sign in to
Fitaily in the browser and choose read-only or read-and-write access.

[Privacy policy](https://fitaily.com/privacy-policy) · [Source](https://github.com/rafafau/fitaily-mcp)
