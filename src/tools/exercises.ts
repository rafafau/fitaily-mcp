import type { McpServer } from "@modelcontextprotocol/server";
import { fitailyGet, fitailySend } from "../api/fitaily-client.js";
import { fitailyPublicUrl } from "../config.js";
import { z } from "zod";
import { listOf } from "../api/types.js";
import type { McpAuth } from "../auth/verify.js";
import { requireScope } from "../auth/verify.js";
import {
  SearchExercisesInput,
  GetExerciseInput,
  CreateExerciseInput,
  SetExerciseMediaInput,
  GetExerciseMediaInput,
  UploadExerciseMediaInput,
} from "../schemas/common.js";
import { JsonObjectOutput, jsonResult, mediaResult } from "../utils/result.js";
import { decodeGifCached, buildContactSheet, buildFrameImages } from "../utils/gif.js";

interface RawExercise {
  id: string;
  name: string;
  category?: string | null;
  muscleGroup?: string | null;
  equipment?: string | null;
  type?: string | null;
  difficulty?: string | null;
  gifSourceId?: string | null;
  gifUrl?: string | null;
  thumbnailUrl?: string | null;
  videoUrl?: string | null;
}

/**
 * The backend stores media as relative paths (`/uploads/exercises/...`).
 * ChatGPT needs an absolute URL to render the animation, so resolve against
 * the public web origin (prod → `https://fitaily.com`, dev → `http://localhost:3001`).
 * Do NOT use the API host here — it is internal (`http://backend:3001`) in Docker.
 */
function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  try {
    return new URL(path, new URL(fitailyPublicUrl()).origin).toString();
  } catch {
    return null;
  }
}

function trimExercise(e: RawExercise): object {
  return {
    id: e.id,
    name: e.name,
    category: e.category ?? null,
    muscle: e.muscleGroup ?? null,
    equipment: e.equipment ?? null,
    type: e.type ?? null,
    difficulty: e.difficulty ?? null,
    media: {
      gifUrl: mediaUrl(e.gifUrl),
      thumbnailUrl: mediaUrl(e.thumbnailUrl),
      videoUrl: mediaUrl(e.videoUrl),
    },
  };
}

/**
 * Exercise catalog. `exerciseId` values from here are what `create_workout_plan`
 * expects — never fabricate ids.
 */
export function registerExerciseTools(server: McpServer, auth: McpAuth, accessToken: string): void {
  server.registerTool(
    "search_exercises",
    {
      title: "Search exercises",
      description:
        "Search the Fitaily exercise catalog (name, category, equipment). Returns exerciseId values and preview media (gif/thumbnail) used when building a workout plan. Call this before create_workout_plan.",
      inputSchema: SearchExercisesInput,
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (input: z.infer<typeof SearchExercisesInput>) => {
      requireScope(auth, "training:read");
      const res = await fitailyGet<
        RawExercise[] | { exercises?: RawExercise[]; items?: RawExercise[]; data?: RawExercise[] }
      >(accessToken, "/exercises/global", {
        search: input.search,
        category: input.category,
        equipment: input.equipment,
      });
      const list = listOf<RawExercise>(res, "exercises", "items", "data");
      return jsonResult({
        exercises: (list as RawExercise[]).slice(0, input.limit ?? 20).map(trimExercise),
      });
    },
  );

  server.registerTool(
    "get_exercise",
    {
      title: "Exercise details",
      description:
        "Single exercise by id (category, muscle group, equipment, type, preview media). Use media.gifUrl to show the movement.",
      inputSchema: GetExerciseInput,
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (input: z.infer<typeof GetExerciseInput>) => {
      requireScope(auth, "training:read");
      const e = await fitailyGet<RawExercise>(accessToken, `/exercises/${input.id}`);
      return jsonResult(trimExercise(e));
    },
  );

  server.registerTool(
    "create_exercise",
    {
      title: "Create a custom exercise",
      description:
        "WRITE: create a custom exercise for the current user. An explicit request to add it is consent — call it without asking again; otherwise confirm name, category and instructions first. Use search_exercises first to avoid duplicates and to find a referenceExerciseId for a preview GIF. Set submitForReview to propose it for the global catalog.",
      inputSchema: CreateExerciseInput,
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (input: z.infer<typeof CreateExerciseInput>) => {
      requireScope(auth, "training:write");
      const created = await fitailySend<RawExercise>(accessToken, "POST", "/exercises", {
        name: input.name,
        category: input.category,
        muscleGroup: input.muscleGroup,
        equipment: input.equipment,
        type: input.type,
        description: input.instructions,
        referenceExerciseId: input.referenceExerciseId,
        submitForReview: input.submitForReview,
      });
      return jsonResult({ exercise: trimExercise(created) });
    },
  );

  server.registerTool(
    "set_exercise_media",
    {
      title: "Attach a generated animation",
      description:
        "WRITE: attach a generated GIF/WebP (by URL) to one of the user's own exercises. Generate the animation first, then call this with the resulting URL. Only works on exercises owned by the current user.",
      inputSchema: SetExerciseMediaInput,
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (input: z.infer<typeof SetExerciseMediaInput>) => {
      requireScope(auth, "training:write");
      const updated = await fitailySend<RawExercise>(accessToken, "POST", `/exercises/${input.exerciseId}/media`, {
        gifUrl: input.gifUrl,
      });
      return jsonResult({ exercise: trimExercise(updated) });
    },
  );

  server.registerTool(
    "upload_exercise_media",
    {
      title: "Upload exercise media",
      description:
        "WRITE: upload a generated GIF/WebP file (base64 data URI) to one of the user's own exercises. The backend validates the format, stores it, generates a thumbnail, assigns the URLs and returns technical metadata — all in one call. Use set_exercise_media instead when you only have a public URL. Note: the base64 payload must fit the MCP body limit (~700 KB binary).",
      inputSchema: UploadExerciseMediaInput,
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (input: z.infer<typeof UploadExerciseMediaInput>) => {
      requireScope(auth, "training:write");
      const res = await fitailySend<RawExercise & { metadata?: unknown }>(
        accessToken,
        "POST",
        `/exercises/${input.exerciseId}/media`,
        { fileBase64: input.fileBase64, format: input.format },
      );
      return jsonResult({
        success: true,
        exerciseId: res.id,
        gifUrl: mediaUrl(res.gifUrl),
        thumbnailUrl: mediaUrl(res.thumbnailUrl),
        metadata: res.metadata ?? null,
      });
    },
  );

  server.registerTool(
    "get_exercise_media",
    {
      title: "Get exercise animation",
      description:
        "Read an exercise's animation so you can actually see it: returns the public GIF URL, technical metadata (dimensions, frame count, duration, loop) and a PNG contact sheet as MCP image content. Set includeFrames to also get individual frames as separate images. Use it to study the movement before generating a new animation.",
      inputSchema: GetExerciseMediaInput,
      outputSchema: JsonObjectOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (input: z.infer<typeof GetExerciseMediaInput>) => {
      requireScope(auth, "training:read");
      const e = await fitailyGet<RawExercise>(accessToken, `/exercises/${input.exerciseId}`);
      const gifUrl = mediaUrl(e.gifUrl);
      if (!gifUrl) {
        return jsonResult(
          { exerciseId: e.id, name: e.name, media: null, error: "This exercise has no animation" },
          { isError: true },
        );
      }
      const maxFrames = input.maxFrames ?? 12;
      const decoded = await decodeGifCached(gifUrl);
      const sheet = await buildContactSheet(decoded, maxFrames);
      const images: { base64: string; mimeType: string }[] = [{ base64: sheet.base64, mimeType: "image/png" }];
      if (input.includeFrames) {
        for (const frame of await buildFrameImages(decoded, maxFrames)) {
          images.push({ base64: frame, mimeType: "image/png" });
        }
      }
      return mediaResult(
        {
          exerciseId: e.id,
          name: e.name,
          media: {
            format: e.gifUrl?.toLowerCase().endsWith(".webp") ? "webp" : "gif",
            gifUrl,
            thumbnailUrl: mediaUrl(e.thumbnailUrl),
            width: decoded.meta.width,
            height: decoded.meta.height,
            frameCount: decoded.meta.frameCount,
            durationMs: decoded.meta.durationMs,
            loop: decoded.meta.loop,
          },
          analysis: { framesIncluded: sheet.framesIncluded, contactSheetIncluded: true },
        },
        images,
      );
    },
  );
}
