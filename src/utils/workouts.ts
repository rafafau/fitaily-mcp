import { listOf, type Workout } from "../api/types.js";

/** `GET /workouts` has no date filter, so the range is applied here. */
export function workoutsBetween(payload: unknown, from?: string, to?: string): Workout[] {
  return listOf<Workout>(payload, "workouts", "sessions").filter((w) => {
    const day = (w.date || w.startTime || "").slice(0, 10);
    return (!from || day >= from) && (!to || day <= to);
  });
}
