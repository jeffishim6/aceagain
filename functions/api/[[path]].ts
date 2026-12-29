/* Cloudflare Pages Functions catch-all for /api/*.
 * All API logic lives in server/worker.ts. */
import { handleRequest } from "../../server/worker";
import type { Env } from "../../server/runtime";

export const onRequest = async (context: {
  request: Request;
  env: Env;
}): Promise<Response> => handleRequest(context.request, context.env);
