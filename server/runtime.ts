/* Cloudflare runtime adapter.
 *
 * The business logic in actions.ts was originally written against the Muse
 * Space SDK (ctx.db / ctx.blobs / ctx.inference / ctx.viewer). This module
 * provides the same surface on Cloudflare so actions.ts can run unchanged
 * (apart from its import line) inside Pages Functions / Workers:
 *
 *   ctx.db()          -> Drizzle ORM over Cloudflare D1 (binding: DB)
 *   ctx.blobs         -> Backblaze B2 private bucket (S3-compatible API,
 *                        keys in B2_KEY_ID / B2_APPLICATION_KEY secrets),
 *                        or a Cloudflare R2 binding (FILES) if bound.
 *                        Served back through short-lived signed
 *                        /api/files/* URLs; the bucket stays private.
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
  /** Cloudflare R2 bucket binding (see wrangler.toml). Optional fallback:
   *  B2 below is the primary file store. */
  FILES?: R2BucketLike;
  /** Secret: Backblaze B2 application key ID. */
  B2_KEY_ID?: string;
  /** Secret: Backblaze B2 application key. Never commit it. */
  B2_APPLICATION_KEY?: string;
  /** B2 bucket name (not a secret). Default "studybuddy-files". */
  B2_BUCKET?: string;
  /** B2 S3 endpoint host (not a secret).
   *  Default "s3.us-west-004.backblazeb2.com". */
  B2_ENDPOINT?: string;
  /** B2 region for SigV4 signing. Default "us-west-004". */
  B2_REGION?: string;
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
  /** Comma-separated admin emails (site owner). Default in wrangler.toml. */
  ADMIN_EMAILS?: string;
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
    /** Stores the file; resolves false (without throwing) when no file
     *  storage is configured, so callers keep extracted text and skip
     *  recording a blob key instead of crashing. */
    put(key: string, bytes: Uint8Array, options?: { contentType?: string }): Promise<boolean>;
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

/* ---------------- file storage: Backblaze B2 (S3 API) ----------------
 *
 * Hand-written AWS Signature Version 4 signing with Web Crypto, so no
 * extra dependency is needed in the Worker. The bucket is private:
 * objects are only reachable through the signed /api/files/* route,
 * which verifies our own signature first, then fetches from B2 with
 * the application key. Keys come from secrets (B2_KEY_ID /
 * B2_APPLICATION_KEY); bucket/endpoint/region are plain vars.
 */

export interface BlobObject {
  body: ReadableStream;
  /** Bytes in this response body (the range length for range requests). */
  size: number;
  contentType: string;
  /** Upstream Content-Range header for range responses, if any. */
  contentRange?: string;
}

interface B2Config {
  keyId: string;
  applicationKey: string;
  bucket: string;
  endpoint: string;
  region: string;
}

function b2Config(env: Env): B2Config | null {
  if (!env.B2_KEY_ID || !env.B2_APPLICATION_KEY) return null;
  return {
    keyId: env.B2_KEY_ID,
    applicationKey: env.B2_APPLICATION_KEY,
    bucket: env.B2_BUCKET || "studybuddy-files",
    endpoint: (env.B2_ENDPOINT || "s3.us-west-004.backblazeb2.com").replace(/^https?:\/\//, "").replace(/\/+$/, ""),
    region: env.B2_REGION || "us-west-004",
  };
}

/** Which file store is active, for /api/health (no secret values). */
export function filesProvider(env: Env): "b2-configured" | "r2" | "none" {
  if (b2Config(env)) return "b2-configured";
  if (env.FILES) return "r2";
  return "none";
}

async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource)));
}

async function hmacBytes(key: Uint8Array | string, message: string): Promise<Uint8Array> {
  const keyBytes = typeof key === "string" ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    "raw", keyBytes as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(message)));
}

/** RFC 3986 encoding as SigV4 requires (encodeURIComponent leaves !'()*). */
function sigV4Encode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

async function b2Request(
  cfg: B2Config,
  method: "PUT" | "GET" | "DELETE",
  key: string,
  options: { body?: Uint8Array; contentType?: string; range?: string } = {},
): Promise<Response> {
  const host = `${cfg.bucket}.${cfg.endpoint}`;
  const canonicalUri = `/${key.split("/").map(sigV4Encode).join("/")}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256Hex(options.body ?? new Uint8Array(0));

  const headers: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (options.contentType) headers["content-type"] = options.contentType;
  const signedHeaderNames = Object.keys(headers).sort();
  const canonicalHeaders = signedHeaderNames.map((n) => `${n}:${(headers[n] ?? "").trim()}\n`).join("");
  const signedHeaders = signedHeaderNames.join(";");
  const canonicalRequest = [
    method, canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256Hex(canonicalRequest)].join("\n");
  let signingKey = await hmacBytes(`AWS4${cfg.applicationKey}`, dateStamp);
  signingKey = await hmacBytes(signingKey, cfg.region);
  signingKey = await hmacBytes(signingKey, "s3");
  signingKey = await hmacBytes(signingKey, "aws4_request");
  const signature = hex(await hmacBytes(signingKey, stringToSign));

  const fetchHeaders: Record<string, string> = {
    ...headers,
    authorization:
      `AWS4-HMAC-SHA256 Credential=${cfg.keyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
  // Host is set by fetch from the URL; sending it explicitly is rejected
  // in some runtimes, and the signed value matches either way.
  delete fetchHeaders.host;
  if (options.range) fetchHeaders.range = options.range;
  if (options.body) fetchHeaders["content-length"] = String(options.body.length);

  return fetch(`https://${host}${canonicalUri}`, {
    method,
    headers: fetchHeaders,
    body: options.body as BodyInit | undefined,
  });
}

async function b2Put(cfg: B2Config, key: string, bytes: Uint8Array, contentType: string): Promise<void> {
  const res = await b2Request(cfg, "PUT", key, { body: bytes, contentType });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new Error(`文件保存失败（存储服务 HTTP ${res.status}）。提取的文字不受影响，请稍后重试上传。${detail ? `服务返回：${detail}` : ""}`);
  }
}

async function b2Get(cfg: B2Config, key: string, range?: string): Promise<BlobObject | null> {
  const res = await b2Request(cfg, "GET", key, { range });
  if (res.status === 404) return null;
  if (!res.ok || !res.body) {
    throw new Error(`文件读取失败（存储服务 HTTP ${res.status}），请稍后重试。`);
  }
  return {
    body: res.body,
    size: Number(res.headers.get("content-length") ?? 0),
    contentType: res.headers.get("content-type") ?? "application/octet-stream",
    contentRange: res.headers.get("content-range") ?? undefined,
  };
}

async function b2Delete(cfg: B2Config, key: string): Promise<void> {
  const res = await b2Request(cfg, "DELETE", key);
  if (!res.ok && res.status !== 404) {
    throw new Error(`文件删除失败（存储服务 HTTP ${res.status}）。`);
  }
}

/** Fetch a stored file for the signed /api/files/* route. */
export async function getBlob(
  env: Env, key: string, range?: { offset: number; length?: number },
): Promise<BlobObject | null> {
  const cfg = b2Config(env);
  if (cfg) {
    const rangeHeader = range
      ? `bytes=${range.offset}-${range.length ? range.offset + range.length - 1 : ""}`
      : undefined;
    return b2Get(cfg, key, rangeHeader);
  }
  if (env.FILES) {
    const object = await env.FILES.get(key, range ? { range } : undefined);
    if (!object) return null;
    return {
      body: object.body,
      size: object.size,
      contentType: object.httpMetadata?.contentType ?? "application/octet-stream",
    };
  }
  return null;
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
        const contentType = options?.contentType ?? "application/octet-stream";
        const cfg = b2Config(env);
        if (cfg) {
          await b2Put(cfg, key, bytes, contentType);
          return true;
        }
        if (env.FILES) {
          await env.FILES.put(key, bytes, { httpMetadata: { contentType } });
          return true;
        }
        // No file storage configured yet: degrade gracefully. Extracted
        // text is already saved by the caller; the original file simply
        // is not kept, and no blob key should be recorded.
        return false;
      },
      getUrl: (key) => signedFileUrl(env, origin, key),
      async delete(key) {
        const cfg = b2Config(env);
        if (cfg) await b2Delete(cfg, key);
        if (env.FILES) await env.FILES.delete(key);
      },
    },
    inference: {
      complete: async (prompt, options) => {
        // Global daily AI-call counter for the admin overview (best effort).
        try {
          const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
          const d1 = env.DB as { prepare: (s: string) => { bind: (...a: unknown[]) => { run: () => Promise<unknown> } } };
          await d1.prepare("INSERT INTO settings(key,value) VALUES(?,'1') ON CONFLICT(key) DO UPDATE SET value=CAST(value AS INTEGER)+1")
            .bind(`aiCalls:${day}`).run();
        } catch { /* counter is best-effort */ }
        return inferenceComplete(env, uiLanguage === "en"
        ? prompt + "\n\n[Output language: The student's interface language is English. Write all explanatory output in English — study guides, question stems/options for non-language subjects, explanations, error analysis, tutor replies, feedback and tips. Exceptions: language-learning material itself keeps its template language (listening scripts, speaking prompts and model answers, writing prompts, source passages, example sentences, and corrections of the student's own text stay in the language being practiced). Keep JSON keys and any enum values exactly as specified in the schema (e.g. difficulty values stay 基础/中等/挑战).]"
        : prompt, options);
      },
    },
    invalidateQueries() {
      /* The web client refetches via React Query after each mutation. */
    },
  };
}
