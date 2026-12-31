/* Cloudflare runtime adapter.
 *
 * The business logic in actions.ts was originally written against the Muse
 * Space SDK (ctx.db / ctx.blobs / ctx.inference / ctx.viewer). This module
 * provides the same surface on Cloudflare so actions.ts can run unchanged
 * (apart from its import line) inside Pages Functions / Workers:
 *
 *   ctx.db()          -> Drizzle ORM over Cloudflare D1 (binding: DB)
 *   ctx.blobs         -> Cloudflare R2 bucket (binding: FILES), served back
 *                        through short-lived signed /api/files/* URLs
 *   ctx.inference     -> any OpenAI-compatible chat API, configured purely
 *                        through environment variables (AI_API_KEY secret,
 *                        AI_BASE_URL, AI_MODEL). No key is ever in code.
 *   ctx.viewer        -> a stable per-browser identity from an HttpOnly
 *                        cookie, so PIN profiles belong to this browser and
 *                        Google sign-in can rebind a profile on any device.
 */
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { z } from "zod";

export { z };

/* Minimal structural types for the Cloudflare bindings we use, so the
 * project typechecks without @cloudflare/workers-types. */
export interface R2ObjectLike {
  body: ReadableStream;
  size: number;
  httpMetadata?: { contentType?: string };
}
export interface R2BucketLike {
  put(key: string, value: Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string, options?: { range?: { offset: number; length?: number } }): Promise<R2ObjectLike | null>;
  delete(key: string): Promise<void>;
}

export interface WorkersAiLike {
  run(model: string, input: Record<string, unknown>): Promise<{ response?: string } | string>;
}

export interface Env {
  /** Cloudflare D1 database binding (see wrangler.toml). */
  DB: unknown;
  /** Cloudflare Workers AI binding (free tier). Used when AI_API_KEY is unset. */
  AI?: WorkersAiLike;
  /** Workers AI text model override. */
  WORKERS_AI_MODEL?: string;
  /** Workers AI vision model override (photo OCR). */
  WORKERS_AI_VISION_MODEL?: string;
  /** Cloudflare R2 bucket binding (see wrangler.toml). Optional: R2 may
   *  not be enabled yet, in which case file uploads are unavailable. */
  FILES?: R2BucketLike;
  /** Secret: API key for the OpenAI-compatible AI provider. */
  AI_API_KEY?: string;
  /** e.g. https://api.openai.com/v1 (default) or another compatible base URL. */
  AI_BASE_URL?: string;
  /** e.g. gpt-4o-mini. Must support vision for photo OCR features. */
  AI_MODEL?: string;
  /** Public Google OAuth Web Client ID (not a secret). */
  GOOGLE_CLIENT_ID?: string;
  /** Secret used to sign file URLs. Set a long random value. */
  AUTH_SECRET?: string;
  /** Optional: viewer id (see /api/whoami) allowed to edit the Google
   *  Client ID from the UI. Normally leave unset and use GOOGLE_CLIENT_ID. */
  OWNER_VIEWER_ID?: string;
}

export type Viewer =
  | { source: "peer"; museId: string; isOwner: boolean }
  | { source: "local"; isOwner: boolean; onBehalfOf?: { museId: string } }
  | { source: "share"; shareId: string; isOwner: boolean };

export interface InferenceImage {
  dataBase64: string;
  mimeType: string;
  filename?: string;
  caption?: string;
}

export interface Ctx {
  env: Env;
  origin: string;
  viewer: Viewer;
  // The Drizzle D1 database; actions.ts calls it as ctx.db<typeof schema>().
  db<T extends Record<string, unknown> = Record<string, never>>(): DrizzleD1Database<T>;
  blobs: {
    put(key: string, bytes: Uint8Array, options?: { contentType?: string }): Promise<void>;
    getUrl(key: string): Promise<string>;
    delete(key: string): Promise<void>;
  };
  inference: {
    complete<S extends z.ZodType>(
      prompt: string,
      options: {
        schema: S;
        system?: string;
        images?: InferenceImage[];
        timeout_secs?: number;
      },
    ): Promise<z.output<S>>;
  };
  invalidateQueries(): void;
}

export interface ActionDef<R extends z.ZodType = z.ZodType, S extends z.ZodType = z.ZodType> {
  description?: string;
  request: R;
  response: S;
  handler: (ctx: Ctx, args: z.output<R>) => Promise<z.output<S>>;
}

export function defineAction<R extends z.ZodType, S extends z.ZodType>(def: ActionDef<R, S>): ActionDef<R, S> {
  return def;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ActionsModule = Record<string, ActionDef<any, any>>;

/* ---------------- signed file URLs (R2) ---------------- */

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return hex(new Uint8Array(sig));
}

export async function signedFileUrl(env: Env, origin: string, key: string): Promise<string> {
  const path = `/api/files/${key.split("/").map(encodeURIComponent).join("/")}`;
  if (!env.AUTH_SECRET) return `${origin}${path}`;
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const sig = await hmacHex(env.AUTH_SECRET, `${key}:${exp}`);
  return `${origin}${path}?exp=${exp}&sig=${sig}`;
}

export async function verifyFileSignature(
  env: Env, key: string, exp: string | null, sig: string | null, hostname = "",
): Promise<boolean> {
  if (!env.AUTH_SECRET) {
    // Fail closed in production: without a signing secret, file URLs would
    // be guessable. Unsigned access is only for local development.
    return hostname === "localhost" || hostname === "127.0.0.1";
  }
  if (!exp || !sig) return false;
  if (Number(exp) * 1000 <= Date.now()) return false;
  const expected = await hmacHex(env.AUTH_SECRET, `${key}:${exp}`);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

/* ---------------- AI inference (OpenAI-compatible) ---------------- */

function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> | null {
  try {
    const toJSONSchema = (z as unknown as {
      toJSONSchema?: (s: z.ZodType) => Record<string, unknown>;
    }).toJSONSchema;
    if (!toJSONSchema) return null;
    const out = toJSONSchema(schema);
    delete out.$schema;
    return out;
  } catch {
    return null;
  }
}

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string | Array<
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } }
  >;
};

async function workersAiCompletion(
  env: Env,
  messages: ChatMessage[],
  options: { json: boolean; timeoutSecs: number },
): Promise<string> {
  const hasImage = messages.some((m) => Array.isArray(m.content) && m.content.some((c) => c.type === "image_url"));
  const model = hasImage
    ? (env.WORKERS_AI_VISION_MODEL || "@cf/meta/llama-3.2-11b-vision-instruct")
    : (env.WORKERS_AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
  const result = await env.AI!.run(model, {
    messages,
    max_tokens: 8192,
    ...(options.json ? { response_format: { type: "json_object" } } : {}),
  });
  const content = typeof result === "string" ? result : result?.response;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("Workers AI 没有返回内容（可能已用完免费额度），请稍后重试。");
  }
  return content;
}

async function chatCompletion(
  env: Env,
  messages: ChatMessage[],
  options: { json: boolean; timeoutSecs: number },
): Promise<string> {
  // External OpenAI-compatible provider wins when a key is configured
  // (e.g. Gemini later); otherwise fall back to Workers AI free tier.
  if (!env.AI_API_KEY) {
    if (env.AI) return workersAiCompletion(env, messages, options);
    throw new Error(
      "AI 尚未配置：请绑定 Workers AI（binding 名 AI），或在 Cloudflare Pages 环境变量中以 Secret 方式设置 AI_API_KEY 与 AI_MODEL，然后重新部署。",
    );
  }
  const base = (env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = env.AI_MODEL || "gpt-4o-mini";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(10, options.timeoutSecs) * 1000);
  try {
    const attempt = async (withJsonMode: boolean) => fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${env.AI_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        messages,
        ...(withJsonMode ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: controller.signal,
    });
    let res = await attempt(options.json);
    // Some OpenAI-compatible providers reject response_format; retry plain.
    if (!res.ok && options.json && (res.status === 400 || res.status === 422)) {
      res = await attempt(false);
    }
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      throw new Error(`AI 服务请求失败（HTTP ${res.status}）。请检查 AI_API_KEY、AI_BASE_URL 与 AI_MODEL 配置。${detail ? `服务返回：${detail}` : ""}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("AI 服务没有返回内容，请稍后重试。");
    }
    return content;
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error("AI 生成超时，请稍后重试，或换一个更快的 AI_MODEL。");
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function inferenceComplete<S extends z.ZodType>(
  env: Env,
  prompt: string,
  options: { schema: S; system?: string; images?: InferenceImage[]; timeout_secs?: number },
): Promise<z.output<S>> {
  const jsonSchema = jsonSchemaOf(options.schema);
  const wantText = !jsonSchema || jsonSchema.type === "string";
  const timeoutSecs = options.timeout_secs ?? 120;

  const userText = wantText
    ? prompt
    : `${prompt}\n\n只输出一个 JSON 对象，不要输出 Markdown 代码块或任何解释文字。JSON 必须严格符合以下 JSON Schema：\n${JSON.stringify(jsonSchema)}`;
  const userContent: ChatMessage["content"] = options.images?.length
    ? [
        { type: "text", text: userText },
        ...options.images.map((img) => ({
          type: "image_url" as const,
          image_url: { url: `data:${img.mimeType};base64,${img.dataBase64}` },
        })),
      ]
    : userText;
  const messages: ChatMessage[] = [
    ...(options.system ? [{ role: "system" as const, content: options.system }] : []),
    { role: "user", content: userContent },
  ];

  const raw = await chatCompletion(env, messages, { json: !wantText, timeoutSecs });
  if (wantText) return options.schema.parse(raw.trim()) as z.output<S>;

  const parseJson = (text: string): unknown => {
    const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    return JSON.parse(cleaned);
  };
  try {
    return options.schema.parse(parseJson(raw)) as z.output<S>;
  } catch (firstError) {
    // One repair round: show the model its own output and the validation
    // problem, ask for corrected JSON only.
    const repair = await chatCompletion(env, [
      ...messages,
      { role: "assistant", content: raw.slice(0, 8000) },
      {
        role: "user",
        content: `上面的输出不符合要求的 JSON Schema（${firstError instanceof Error ? firstError.message.slice(0, 500) : "格式错误"}）。请只输出修正后的完整 JSON 对象，不要解释。`,
      },
    ], { json: true, timeoutSecs });
    return options.schema.parse(parseJson(repair)) as z.output<S>;
  }
}

/* ---------------- context factory ---------------- */

export function createCtx(env: Env, origin: string, viewer: Viewer, uiLanguage: "zh-CN" | "en" = "zh-CN"): Ctx {
  const db = drizzle(env.DB as never);
  return {
    env,
    origin,
    viewer,
    db: (() => db) as Ctx["db"],
    blobs: {
      async put(key, bytes, options) {
        if (!env.FILES) {
          throw new Error("文件上传暂未开通：本站尚未启用文件存储（R2），请先粘贴文字内容，或等站长开通后再上传 PDF/照片/音频。");
        }
        await env.FILES.put(key, bytes, {
          httpMetadata: { contentType: options?.contentType ?? "application/octet-stream" },
        });
      },
      getUrl: (key) => signedFileUrl(env, origin, key),
      async delete(key) {
        if (!env.FILES) return;
        await env.FILES.delete(key);
      },
    },
    inference: {
      complete: (prompt, options) => inferenceComplete(env, uiLanguage === "en"
        ? prompt + "\n\n[Output language: The student's interface language is English. Write all explanatory output in English — study guides, question stems/options for non-language subjects, explanations, error analysis, tutor replies, feedback and tips. Exceptions: language-learning material itself keeps its template language (listening scripts, speaking prompts and model answers, writing prompts, source passages, example sentences, and corrections of the student's own text stay in the language being practiced). Keep JSON keys and any enum values exactly as specified in the schema (e.g. difficulty values stay 基础/中等/挑战).]"
        : prompt, options),
    },
    invalidateQueries() {
      /* The web client refetches via React Query after each mutation. */
    },
  };
}
