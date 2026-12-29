#!/usr/bin/env node
/* Sync the UI + business logic from the Muse Space source into this
 * standalone Cloudflare project.
 *
 * Run from inside the Muse workspace (the Space source must be the parent
 * directory of cloudflare-app/):
 *   node scripts/sync-from-space.mjs
 *
 * It copies:
 *   ../client/src/App.tsx    -> src/App.tsx        (import + copy rewrites)
 *   ../client/src/theme.css  -> src/theme.css
 *   ../server/src/actions.ts -> server/actions.ts  (import + env rewrites)
 *   ../server/src/schema.ts  -> server/schema.ts
 *   ../icon.webp             -> public/icon.webp
 *
 * Hand-written standalone files (src/api.ts, src/main.tsx, src/sdk-client.tsx,
 * src/pdf.tsx, src/fields.ts, server/runtime.ts, server/worker.ts,
 * functions/, migrations/, configs) are never touched.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const spaceRoot = join(appRoot, "..");

function replaceAll(text, pairs, label) {
  for (const [from, to] of pairs) {
    if (!text.includes(from)) {
      console.warn(`[sync] ${label}: pattern not found (skipped): ${from.slice(0, 80)}...`);
      continue;
    }
    text = text.split(from).join(to);
  }
  return text;
}

/* ---- client: App.tsx ---- */
let app = readFileSync(join(spaceRoot, "client/src/App.tsx"), "utf8");
app = replaceAll(app, [
  [
    'import { SafeAreaTopScrim, setFailureNoticeText, fileToBase64 } from "@hatch/space-sdk/client";',
    'import { SafeAreaTopScrim, setFailureNoticeText, fileToBase64 } from "./sdk-client";',
  ],
  [
    'import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };',
    'import { actionFields } from "./fields";',
  ],
  ['import { PdfViewer } from "@hatch/space-sdk/pdf";', 'import { PdfViewer } from "./pdf";'],
  ['import type { Actions } from "../../server/src/actions";', 'import type { Actions } from "../server/actions";'],
  // Copy that only makes sense inside the Muse sandboxed iframe.
  [
    '"Google 登录在当前 Muse 内嵌页面中无法完成：内嵌页面运行在沙盒环境里，没有可注册到 Google 的稳定域名，Google 的登录脚本也无法读取它需要的 cookie。已保存的 Client ID 配置会保留，等平台上线公开网站域名后即可启用；现在请继续使用学习者档案 / PIN，你的数据不受影响。";',
    '"Google 登录在当前页面环境中无法完成（浏览器拦截了 Google 登录脚本需要的 cookie，或当前域名还没有加入 Google Cloud 的 Authorized JavaScript origins）。请确认本站域名已加入该 OAuth Client 的 origins；在此之前可继续使用学习者档案 / PIN，你的数据不受影响。";',
  ],
  [
    '? "Google Client ID 已保存。当前内嵌页面受沙盒限制，Google 登录要等公开网站域名上线后才能真正使用。"',
    '? "Google Client ID 已保存。若登录仍失败，请确认本站域名已加入 Google Cloud 的 Authorized JavaScript origins。"',
  ],
  [
    "当前 Space 还没有配置 Google OAuth，因此按钮不可用，也不会假装登录成功；PIN 学习者档案可正常使用。",
    "本站还没有配置 Google OAuth（环境变量 GOOGLE_CLIENT_ID），因此按钮不可用，也不会假装登录成功；PIN 学习者档案可正常使用。",
  ],
  ['"Google 登录配置说明（Space 所有者）"', '"Google 登录配置说明（站长）"'],
  [
    `            当前 Space 运行在 Muse 的沙盒内嵌页面中（无 allow-same-origin），页面没有可注册到 Google 的稳定域名，
            Google 的登录脚本读取 cookie 时会被浏览器拦截，因此 Google 登录在内嵌页面里无法真正完成——
            这不是 Client ID 配错。已保存的 Client ID 会保留，平台上线公开网站域名后，把该域名填入
            Authorized JavaScript origins 即可启用。这里采用 Google Identity Services 的 ID token 流程：`,
    `            本站部署在 Cloudflare Pages 上，有真实域名，Google 登录可以真正启用：把本站的完整 origin
            （形如 https://ai-study-platform.pages.dev，不带路径）填入 Google Cloud 该 OAuth Client 的
            Authorized JavaScript origins 即可。这里采用 Google Identity Services 的 ID token 流程：`,
  ],
  [
    `              Authorized JavaScript origins：填入公开网站的 origin（形如 https://你的域名）。
              Muse 内嵌页面是沙盒环境、没有稳定 origin，填任何地址都无法让内嵌页面里的 Google 登录跑通，
              需要等公开网站域名上线后再启用。`,
    `              Authorized JavaScript origins：填入本站的 origin（形如 https://ai-study-platform.pages.dev，
              或你绑定的自定义域名 https://你的域名），不要带路径、不要带末尾斜杠。本地开发可另加 http://localhost:8788。`,
  ],
  [
    "把生成的 Client ID（形如 xxxx.apps.googleusercontent.com，公开标识、不是密钥）填到下方并保存。",
    "把生成的 Client ID（形如 xxxx.apps.googleusercontent.com，公开标识、不是密钥）设置到 Cloudflare Pages 的环境变量 GOOGLE_CLIENT_ID 并重新部署；站长也可以在下方保存到数据库。",
  ],
  [
    `              Client Secret 绝不能填进前端或发在聊天里。公开网站部署时通过服务端环境变量配置：
              GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET、AUTH_SECRET（会话签名密钥）。`,
    `              Client Secret 绝不能填进前端或发在聊天里。本站的 ID token 流程不需要 Client Secret；
              服务端密钥只有 AI_API_KEY 与 AUTH_SECRET，通过 Cloudflare 的 Secret 环境变量配置。`,
  ],
  [
    '<p className="text-[var(--dim)]">只有 Space 所有者可以填写 Client ID 配置。</p>',
    '<p className="text-[var(--dim)]">Client ID 由站长通过 Cloudflare 环境变量 GOOGLE_CLIENT_ID 配置，普通访客不能修改。</p>',
  ],
  [
    `        这里是「学习者档案 + PIN」，绑定当前 Space 身份（{data.viewerKind === "owner" ? "Space 所有者" : data.viewerKind === "peer" ? "被邀请的 Muse 连接" : "访客链接"}）；
        它不是可公开注册的邮箱账号。正式邮箱注册、邮箱验证与找回密码需要公开网站域名后另行接入，Google 登录见下方配置状态。`,
    `        这里是「学习者档案 + PIN」，绑定当前浏览器（{data.viewerKind === "owner" ? "站长" : "本浏览器访客"}）；
        用 Google 登录后，档案与数据会跟随你的 Google 账号，换设备登录同一账号即可回到同一份数据。`,
  ],
  [
    "忘记 PIN 时：当前 Space 内没有邮箱找回，Google 登录在内嵌页面中也无法使用（需等公开网站域名上线）；只能由 Space 所有者在数据层面处理，平台不会提供绕过 PIN 的入口，请妥善保管 PIN。",
    "忘记 PIN 时：本站没有邮箱找回；如果该档案已绑定 Google，可用 Google 登录进入后重设 PIN。平台不会提供绕过 PIN 的入口，请妥善保管 PIN。",
  ],
  [
    `          PIN 在服务端加盐哈希保存，连续输错 5 次锁定 5 分钟。忘记 PIN 时当前 Space 内没有邮箱找回通道，
          Google 登录在内嵌页面中也无法使用（需等公开网站域名上线），请妥善保管 PIN。`,
    `          PIN 在服务端加盐哈希保存，连续输错 5 次锁定 5 分钟。忘记 PIN 时本站没有邮箱找回通道；
          已绑定 Google 的档案可用 Google 登录进入后重设，请妥善保管 PIN。`,
  ],
  [
    "关于链接：当前 Space 没有可公开打开的直达链接，这里不会生成假链接。接收者需要先被邀请打开这个 Space，",
    "关于链接：本站是公开网站，接收者打开本站网址后，",
  ],
  [
    "接收者需要先被邀请打开这个 Space，",
    "接收者打开本站网址后，",
  ],
  ["邀请码只在本 Space 内有效。", "邀请码只在本站内有效。"],
], "App.tsx");
writeFileSync(join(appRoot, "src/App.tsx"), app);

/* ---- client: theme.css (unchanged) ---- */
copyFileSync(join(spaceRoot, "client/src/theme.css"), join(appRoot, "src/theme.css"));

/* ---- server: actions.ts ---- */
let actions = readFileSync(join(spaceRoot, "server/src/actions.ts"), "utf8");
actions = replaceAll(actions, [
  [
    'import { defineAction, z, type ActionsModule, type Ctx} from "@hatch/space-sdk";',
    'import { defineAction, z, type ActionsModule, type Ctx } from "./runtime";',
  ],
  // Google Client ID comes from the environment on the public site; the
  // database setting remains as a fallback for the owner UI.
  [
    `async function googleClientId(ctx: Ctx): Promise<string | null> {
  return getSetting(ctx, "googleClientId");
}`,
    `async function googleClientId(ctx: Ctx): Promise<string | null> {
  return ctx.env.GOOGLE_CLIENT_ID?.trim() || getSetting(ctx, "googleClientId");
}`,
  ],
  [
    'throw new Error("只有 Space 所有者可以配置 Google 登录。");',
    'throw new Error("只有站长可以配置 Google 登录（通过 Cloudflare 环境变量 GOOGLE_CLIENT_ID）。");',
  ],
  [
    'throw new Error("Google 登录尚未配置：需要 Space 所有者先在 Google Cloud 创建 OAuth Web Client 并填入 Client ID。");',
    'throw new Error("Google 登录尚未配置：需要站长在 Google Cloud 创建 OAuth Web Client，并把 Client ID 设置到环境变量 GOOGLE_CLIENT_ID。");',
  ],
  ["当前是访客链接身份，不能创建档案。请通过被邀请的 Muse 账号打开此 Space。", "当前是游客模式，不能创建档案。请刷新页面后重试。"],
  ["不属于当前 Space 身份", "不属于当前浏览器身份"],
  ["注：接收者需要先被邀请打开这个 Space；分享码只在本 Space 内有效。", "注：接收者打开本站网址后输入分享码即可；分享码只在本站内有效。"],
], "actions.ts");
writeFileSync(join(appRoot, "server/actions.ts"), actions);

/* ---- server: schema.ts (unchanged) ---- */
copyFileSync(join(spaceRoot, "server/src/schema.ts"), join(appRoot, "server/schema.ts"));

/* ---- icon ---- */
const icon = join(spaceRoot, "icon.webp");
if (existsSync(icon)) copyFileSync(icon, join(appRoot, "public/icon.webp"));

console.log("[sync] done: src/App.tsx, src/theme.css, server/actions.ts, server/schema.ts, public/icon.webp");
