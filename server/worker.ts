/* HTTP entry point for Cloudflare Pages Functions (see functions/api).
 *
 * Routes:
 *   POST /api/actions   { action: string, args: object } -> action result
 *   GET  /api/files/*   signed file download (B2/R2) (PDF / photo / audio)
 *   GET  /api/health    configuration checklist (booleans only, no secrets)
 *   GET  /api/whoami    this browser's viewer id (for OWNER_VIEWER_ID)
 *
 * Identity: a random viewer id in an HttpOnly cookie. Learner profiles are
 * bound to it (PIN profiles stay on this browser); Google sign-in rebinds
 * the Google profile to whichever browser signs in, so data follows the
 * Google account across devices.
 */
import { Actions } from "./actions";
import {
  createCtx, filesProvider, getBlob, verifyFileSignature,
  type ActionDef, type Env, type Viewer,
} from "./runtime";

const VIEWER_COOKIE = "viewer_id";

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const origin = url.origin;

  let viewerId = readCookie(request, VIEWER_COOKIE);
  const isNewViewer = !viewerId || !/^[A-Za-z0-9-]{16,80}$/.test(viewerId);
  if (isNewViewer) viewerId = crypto.randomUUID();
  const setCookie = isNewViewer
    ? {
        "set-cookie":
          `${VIEWER_COOKIE}=${viewerId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`
          + (url.protocol === "https:" ? "; Secure" : ""),
      }
    : undefined;

  const viewer: Viewer = {
    source: "peer",
    museId: viewerId as string,
    isOwner: !!env.OWNER_VIEWER_ID && env.OWNER_VIEWER_ID === viewerId,
  };

  try {
    if (url.pathname === "/api/health") {
      return jsonResponse({
        ok: true,
        databaseBound: !!env.DB,
        filesBound: filesProvider(env) !== "none",
        filesProvider: filesProvider(env),
        googleConfigured: !!env.GOOGLE_CLIENT_ID,
        aiConfigured: !!env.AI_API_KEY || !!env.AI,
        aiProvider: env.AI_API_KEY ? "external" : env.AI ? "workers-ai" : "none",
        aiModel: env.AI_MODEL || "gpt-4o-mini",
        fileSigningConfigured: !!env.AUTH_SECRET,
      }, 200, setCookie);
    }

    if (url.pathname === "/api/whoami") {
      return jsonResponse({ viewerId, isOwner: viewer.isOwner }, 200, setCookie);
    }

    if (url.pathname.startsWith("/api/files/") && request.method === "GET") {
      if (filesProvider(env) === "none") {
        return jsonResponse({ error: "文件服务暂未开通：本站尚未配置文件存储。" }, 503, setCookie);
      }
      const key = url.pathname.slice("/api/files/".length).split("/").map(decodeURIComponent).join("/");
      const ok = await verifyFileSignature(env, key, url.searchParams.get("exp"), url.searchParams.get("sig"), url.hostname);
      if (!ok) {
        return jsonResponse({
          error: env.AUTH_SECRET
            ? "文件链接已过期或无效，请刷新页面后重试。"
            : "文件服务尚未配置：站长需在 Cloudflare 环境变量中以 Secret 方式设置 AUTH_SECRET 并重新部署。",
        }, 403, setCookie);
      }

      const rangeHeader = request.headers.get("range");
      const rangeMatch = rangeHeader?.match(/^bytes=(\d+)-(\d*)$/);
      const object = await getBlob(env, key, rangeMatch
        ? {
            offset: Number(rangeMatch[1]),
            ...(rangeMatch[2] ? { length: Number(rangeMatch[2]) - Number(rangeMatch[1]) + 1 } : {}),
          }
        : undefined);
      if (!object) return jsonResponse({ error: "文件不存在。" }, 404, setCookie);

      const headers = new Headers({
        "content-type": object.contentType,
        "cache-control": "private, max-age=3600",
        "accept-ranges": "bytes",
        "content-disposition": "inline",
        ...(setCookie ?? {}),
      });
      if (rangeMatch) {
        const start = Number(rangeMatch[1]);
        const end = rangeMatch[2] ? Number(rangeMatch[2]) : start + object.size - 1;
        headers.set("content-range", object.contentRange ?? `bytes ${start}-${end}/${start + object.size}`);
        headers.set("content-length", String(object.size));
        return new Response(object.body, { status: 206, headers });
      }
      headers.set("content-length", String(object.size));
      return new Response(object.body, { status: 200, headers });
    }

    if (url.pathname === "/api/actions" && request.method === "POST") {
      const body = (await request.json().catch(() => null)) as
        | { action?: string; args?: unknown; uiLanguage?: string }
        | null;
      const name = body?.action ?? "";
      const def = (Actions as unknown as Record<string, ActionDef>)[name];
      if (!def) return jsonResponse({ error: `未知操作：${name}` }, 404, setCookie);

      const parsedArgs = def.request.safeParse(body?.args ?? {});
      if (!parsedArgs.success) {
        const issue = parsedArgs.error.issues[0];
        return jsonResponse(
          { error: `参数不正确${issue ? `（${issue.path.join(".")}：${issue.message}）` : ""}。` },
          400, setCookie,
        );
      }
      const ctx = createCtx(env, origin, viewer, body?.uiLanguage === "en" ? "en" : "zh-CN");
      const result = await def.handler(ctx, parsedArgs.data);
      const parsedResult = def.response.safeParse(result);
      if (!parsedResult.success) {
        console.error(`action ${name} response failed schema validation`, parsedResult.error.issues.slice(0, 3));
      }
      return jsonResponse(parsedResult.success ? parsedResult.data : result, 200, setCookie);
    }

    return jsonResponse({ error: "Not found" }, 404, setCookie);
  } catch (e) {
    const message = e instanceof Error && e.message ? e.message : "服务器出错，请稍后重试。";
    console.error("request failed", url.pathname, e);
    return jsonResponse({ error: message }, 500, setCookie);
  }
}
