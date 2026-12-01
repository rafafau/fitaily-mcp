import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { fitailySend } from "../api/fitaily-client.js";
import { jsonResult } from "../utils/result.js";

interface ToolConfig {
  annotations?: { readOnlyHint?: boolean };
  inputSchema?: z.ZodObject<z.ZodRawShape>;
  [key: string]: unknown;
}

type ToolHandler = (...args: any[]) => any;
type RegisterTool = (name: string, config: ToolConfig, handler: ToolHandler) => unknown;

interface CreatedConfirmation {
  id: string;
  approvalUrl: string;
  expiresAt: string;
}

/**
 * Wraps every mutating tool registration. A call first creates a pending
 * server-side confirmation; only a second call with its approved one-time ID
 * reaches the original tool handler.
 */
export function withWriteConfirmation(server: McpServer, accessToken: string): McpServer {
  return new Proxy(server, {
    get(target, property, receiver) {
      if (property !== "registerTool") {
        return Reflect.get(target, property, receiver);
      }

      const registerTool = target.registerTool.bind(target) as unknown as RegisterTool;
      return (name: string, config: ToolConfig, handler: ToolHandler) => {
        if (config.annotations?.readOnlyHint === true) {
          return registerTool(name, config, handler);
        }

        if (!config.inputSchema) {
          throw new Error(`Mutating MCP tool "${name}" must define an object input schema.`);
        }

        const inputSchema = config.inputSchema.extend({
          confirmationId: z.string().min(1).optional(),
        });

        return registerTool(
          name,
          { ...config, inputSchema },
          async (input: Record<string, unknown>, ...rest: unknown[]) => {
            const { confirmationId, ...payload } = input;
            if (typeof confirmationId !== "string") {
              const confirmation = await fitailySend<CreatedConfirmation>(accessToken, "POST", "/mcp/confirmations", {
                toolName: name,
                payload,
              });
              return jsonResult({
                status: "confirmation_required",
                confirmationId: confirmation.id,
                approvalUrl: confirmation.approvalUrl,
                expiresAt: confirmation.expiresAt,
              });
            }

            await fitailySend(accessToken, "POST", `/mcp/confirmations/${encodeURIComponent(confirmationId)}/consume`, {
              toolName: name,
              payload,
            });
            return handler(payload, ...rest);
          },
        );
      };
    },
  });
}
