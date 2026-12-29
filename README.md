# AI 全科智能学习与考试复习平台（Cloudflare 公开网站版）

面向所有科目的 AI 学习平台：上传 PDF / 笔记照片 / 文本或粘贴文字，生成复习指南、关键术语与记忆卡片；按知识点与难度生成专项练习和限时模拟考试；答题后有成绩、逐步讲解、错因分析、错题本与薄弱知识点强化；另有真实听力（浏览器语音分角色朗读 + 精听听写）、口语录音评分、29 个模板的写作批改、AI 导师与学习进度追踪。考试类别覆盖学校课程、AP、SAT、ACT、TOEFL、IELTS、CET-4/6、中考、高考、考研英语、TEM-4/8、IB、A-Level/GCSE、GRE/GMAT、大学课程与自定义。

本仓库是可独立部署的公开网站版本，部署在 Cloudflare 上，因此有真实域名，**Google 登录可以真正启用**（在 Muse Space 的沙盒内嵌页面里 Google 登录脚本会被拦截）。

## 架构

| 层 | 技术 |
| --- | --- |
| 前端 | React 19 + Vite + Tailwind CSS 4，Cloudflare Pages 静态托管 |
| 后端 | Cloudflare Pages Functions（Workers），`functions/api/[[path]].ts` → `server/worker.ts` |
| 业务逻辑 | `server/actions.ts`（70 个 action：资料/指南/卡片/题集/听口/写作/档案/分享/小组/Google 登录） |
| 数据库 | Cloudflare D1（SQLite），Drizzle ORM，绑定名 `DB` |
| 文件存储 | Cloudflare R2（上传的 PDF/照片/音频/录音/头像），绑定名 `FILES`，通过限时签名 URL 提供 |
| AI | 任意 OpenAI 兼容 Chat API（环境变量配置），结构化输出用 zod schema 校验，照片 OCR 需要视觉模型 |
| 身份 | 浏览器 HttpOnly cookie 标识 + 学习者档案/PIN；Google 登录用 Google Identity Services ID token，服务端验签（签名/issuer/audience/expiry/nonce） |

目录：

```
src/          前端（App.tsx 为全部界面；api.ts 为类型化 RPC 客户端）
server/       actions.ts 业务逻辑、schema.ts 表结构、runtime.ts Cloudflare 适配层、worker.ts HTTP 入口
functions/    Pages Functions 路由（/api/*）
migrations/   D1 建表 SQL
public/       图标、_routes.json、_redirects
scripts/      sync-from-space.mjs（在 Muse 工作区内把 Space 源码同步到本项目）
wrangler.toml Cloudflare 配置（绑定与公开变量；密钥不在这里）
```

## 部署步骤（GitHub → Cloudflare Pages）

### 1. 推送到 GitHub

把本目录的全部内容作为仓库根目录推送到 `jeffishim6/ai-study-platform` 的 `main` 分支。`.gitignore` 已排除 `node_modules/`、`dist/`、`.dev.vars`、数据库文件等；**任何密钥都不要提交**。

### 2. 创建 D1 数据库与 R2 存储桶

在 Cloudflare 控制台（或用 wrangler CLI）：

```bash
npx wrangler d1 create ai-study-platform-db
npx wrangler r2 bucket create ai-study-platform-files
```

把 `d1 create` 输出的 `database_id` 填进 `wrangler.toml`（这不是密钥，可以提交）。

### 3. 初始化数据库表

```bash
npm install
npm run db:migrate:remote   # 对远程 D1 执行 migrations/0001_init.sql
```

也可以在控制台 D1 → Console 里粘贴执行 `migrations/0001_init.sql`。

### 4. 连接 Pages 项目

Cloudflare 控制台 → Workers & Pages → Create → Pages → Connect to Git，选择 `ai-study-platform` 仓库：

- Production branch：`main`
- Build command：`npm run build`
- Build output directory：`dist`
- Root directory：`/`（仓库根目录即本项目）

### 5. 绑定 D1 / R2 并设置环境变量

Pages 项目 → Settings → Functions：

- D1 database bindings：变量名 `DB` → `ai-study-platform-db`
- R2 bucket bindings：变量名 `FILES` → `ai-study-platform-files`

Settings → Environment variables（Production，Preview 如需测试也同样设置）：

| 变量 | 类型 | 说明 |
| --- | --- | --- |
| `AI_API_KEY` | **Secret** | AI 服务商的 API Key。绝不写进代码或仓库 |
| `AUTH_SECRET` | **Secret** | 文件签名密钥，长随机字符串，如 `openssl rand -hex 32` 生成 |
| `AI_MODEL` | 普通变量 | 模型名，如 `gpt-4o-mini`（需支持视觉才能用照片 OCR） |
| `AI_BASE_URL` | 普通变量 | OpenAI 兼容接口地址，默认 `https://api.openai.com/v1` |
| `GOOGLE_CLIENT_ID` | 普通变量 | Google OAuth Web Client ID（公开标识，不是密钥） |
| `OWNER_VIEWER_ID` | 普通变量（可选） | 允许在网页 UI 里修改 Client ID 的浏览器标识（打开 `/api/whoami` 查看自己的）；一般不用设 |

设置后重新部署一次（Deployments → Retry deployment，或推送新提交）。

### 6. 配置 Google 登录 origin

部署后得到地址，如 `https://ai-study-platform.pages.dev`。到 Google Cloud Console → APIs & Services → Credentials → 打开已创建的 Web OAuth Client：

- **Authorized JavaScript origins** 添加：`https://ai-study-platform.pages.dev`（完整 origin，不带路径、不带末尾斜杠）。绑自定义域名后把 `https://你的域名` 也加上；本地开发可加 `http://localhost:8788`。
- **Authorized redirect URIs**：本平台用 ID token 流程，不需要填。
- OAuth 同意屏幕若还在 Testing 状态，只有测试用户列表里的 Google 账号能登录；要对所有人开放需在 Google Cloud 里 Publish app。
- Client Secret 本流程用不到，不要填到任何前端或仓库里。

然后打开网站「我的」页，点「使用 Google 登录」即可。首次登录自动创建档案并导入姓名/头像/邮箱；登录时可选择合并现有 PIN 档案的数据；之后在任何设备用同一 Google 账号登录都会回到同一份数据。

### 7. 验证

- 打开 `https://你的域名/api/health`：应看到 `databaseBound/filesBound/googleConfigured/aiConfigured/fileSigningConfigured` 均为 `true`。
- 打开首页，创建学习者档案 → 粘贴一段资料 → 生成复习指南与卡片 → 做一套练习，确认全流程可用。
- 「我的」页测试 Google 登录。

## 本地开发

```bash
npm install
cp .dev.vars.example .dev.vars   # 填入自己的 AI_API_KEY 等（不要提交）
npm run db:migrate:local         # 初始化本地 D1
npm run cf:dev                   # 构建并用 wrangler pages dev 在 http://localhost:8788 运行（含 Functions/D1/R2 本地模拟）
```

只改前端界面时可用 `npm run dev`（Vite，`/api` 代理到 8788 的 wrangler）。

## AI 服务商说明

`server/runtime.ts` 调用 OpenAI 兼容的 `POST {AI_BASE_URL}/chat/completions`，结构化生成（指南/题目/批改等）通过 JSON Schema 约束 + zod 校验，校验失败会自动让模型修复一次。因此只要服务商提供 OpenAI 兼容接口即可，例如 OpenAI 官方、OpenRouter、DeepSeek、Gemini 的 OpenAI 兼容端点等，改 `AI_BASE_URL` 与 `AI_MODEL` 即可。注意：

- 照片转文字（笔记照片、作文照片）需要**视觉模型**；纯文本模型会在这一步报错，其余功能不受影响。
- 公开网站上任何访客都能触发 AI 生成，费用记在你的 API Key 上。建议在服务商处设置用量上限/预算告警；如需限制，可在 Cloudflare 给 `/api/actions` 加 Rate Limiting 规则，或用 Cloudflare Access 限制访问范围。
- 未配置 `AI_API_KEY` 时，AI 功能会给出明确中文提示，不会假装生成。

## 数据说明

- 本站是全新数据库，**不会自动带入 Muse Space 里的数据**，Space 的功能与数据不受影响。Space 里可在「我的 → 数据导出」导出档案 JSON/文本留存；资料原文可重新粘贴/上传到本站。
- 学习者档案默认绑定当前浏览器 cookie；换浏览器/清 cookie 后 PIN 档案不会自动跟随，**绑定 Google 登录后数据跟随 Google 账号**，推荐使用。
- 分享码、学习小组在本站内有效；接收者打开本站网址输入分享码即可预览/导入。
- 上传文件与录音存在 R2，页面通过 1 小时有效的签名链接访问；删除资料/档案会同步删除对应文件。

## 与 Space 版的差异

- PDF 预览改用浏览器内置查看器（本站文件同源签名链接，安全可用）。
- 输入框不再有构建期注入的长度限制，服务端 zod 校验不变。
- Google Client ID 优先读环境变量 `GOOGLE_CLIENT_ID`；未设置时站长（`OWNER_VIEWER_ID`）可在 UI 保存到数据库。
- 其余功能与 Space 版一致：18 类考试 category、听力口语、写作批改、分享与小组、进度统计等。

## 故障排查

| 现象 | 检查 |
| --- | --- |
| 首页打开但数据加载失败 | `/api/health` 看 `databaseBound`；确认 Pages 已绑定 D1（变量名 `DB`）且已执行迁移，改绑定后需重新部署 |
| AI 生成报错「AI 尚未配置」 | `AI_API_KEY` 是否以 Secret 设置在 Production 环境；`AI_MODEL` 是否为该服务商存在的模型 |
| AI 生成报错 HTTP 401/404 | Key 是否有效；`AI_BASE_URL` 是否与服务商文档一致（注意是否需要 `/v1` 后缀） |
| Google 登录按钮不可用 | `GOOGLE_CLIENT_ID` 是否设置；`/api/health` 的 `googleConfigured` |
| Google 登录报 origin 不匹配 | Google Cloud 的 Authorized JavaScript origins 是否包含本站完整 origin（协议+域名，无路径）；刚修改需等几分钟生效 |
| 只有自己的账号能登录 Google | OAuth 同意屏幕还在 Testing：把账号加入测试用户，或 Publish app |
| 上传文件后打不开 | R2 绑定变量名是否为 `FILES`；`AUTH_SECRET` 设置后需重新部署；签名链接 1 小时过期，刷新页面即可 |
