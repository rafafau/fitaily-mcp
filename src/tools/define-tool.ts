import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { requireScope, type McpAuth } from "../auth/verify.js";
import { JsonObjectOutput } from "../utils/result.js";

export type ToolAccess = "read" | "write" | "destructive";

export interface ToolContext {
  auth: McpAuth;
  accessToken: string;
}

interface ToolOptions<S extends z.ZodObject<z.ZodRawShape>> {
  title: string;
  description: string;
  inputSchema: S;
  /** OAuth scope required before the handler runs; `null` = handler checks scopes itself (branch-dependent tools). */
  scope: string | null;
  access: ToolAccess;
  openWorld?: boolean;
  idempotent?: boolean;
}

/**
 * Registers one tool with the shared invariants: object output schema,
 * annotations derived from `access`, and the scope check before the handler.
 */
export function createRegisterTool(server: McpServer, ctx: ToolContext) {
  return function registerTool<S extends z.ZodObject<z.ZodRawShape>>(
    name: string,
    opts: ToolOptions<S>,
    handler: (input: z.infer<S>) => Promise<CallToolResult>,
  ): void {
    // One cast at the SDK boundary: the SDK's generic overloads cannot express
    // "schema stays exactly the caller's S" through this passthrough wrapper.
    (server.registerTool as (...args: unknown[]) => unknown)(
      name,
      {
        title: opts.title,
        description: opts.description,
        inputSchema: opts.inputSchema,
        outputSchema: JsonObjectOutput,
        annotations: {
          readOnlyHint: opts.access === "read",
          destructiveHint: opts.access === "destructive",
          ...(opts.idempotent ? { idempotentHint: true } : {}),
          openWorldHint: opts.openWorld ?? false,
        },
      },
      async (input: z.infer<S>) => {
        if (opts.scope) requireScope(ctx.auth, opts.scope);
        return handler(input);
      },
    );
  };
}
