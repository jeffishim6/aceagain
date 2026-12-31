/* Typed RPC client for the Cloudflare backend.
 * Types come straight from server/actions.ts; at runtime every call is a
 * POST to /api/actions (Pages Functions). */
import type { z } from "zod";
import type { Actions } from "../server/actions";

export type ApiResponse<T, K extends keyof T> =
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  T[K] extends (...args: any[]) => Promise<infer R> ? R : never;

type ActionClient = {
  [K in keyof typeof Actions]: (
    args: z.input<(typeof Actions)[K]["request"]>,
  ) => Promise<z.output<(typeof Actions)[K]["response"]>>;
};

// The server binds profiles to a viewer_id cookie. Parallel first requests
// without the cookie would each mint a different viewer id and the browser
// would keep only the last one — leaving the profile bound to another id
// and the UI stuck in guest mode. Initialize the cookie once, first.
let cookieReady: Promise<void> | null = null;
function ensureViewerCookie(): Promise<void> {
  if (!cookieReady) {
    cookieReady = fetch("/api/whoami", { credentials: "same-origin" })
      .then(() => undefined)
      .catch(() => undefined);
  }
  return cookieReady;
}

async function callAction(name: string, args: unknown): Promise<unknown> {
  await ensureViewerCookie();
  const res = await fetch("/api/actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ action: name, args: args ?? {}, uiLanguage: (window as unknown as { __uiLanguage?: string }).__uiLanguage ?? "zh-CN" }),
  });
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) {
    throw new Error(data?.error || `请求失败（HTTP ${res.status}），请稍后重试。`);
  }
  return data;
}

export const api = new Proxy(
  {},
  {
    get: (_target, prop) => (args: unknown) => callAction(String(prop), args),
  },
) as unknown as ActionClient;
