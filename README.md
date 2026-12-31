# AceAgain · 错过的题，再 Ace 一次

> Practice. Fix your misses. Ace it again.

**在线使用：https://ai-study-platform.pages.dev**（免费使用，AI 每日额度有限）

AceAgain 是面向所有科目与考试的 AI 学习复习平台，中英双语界面。核心想法很简单：把资料整理、理解、记忆和考试模拟放在一个地方，让复习更简单、高效、有针对性。

## 怎么用

首页「开始复习」是一个统一表单，**每一项都是可选的，填任意一项就能生成**：

- **复习主题（可选）**：例如「光合作用」「CET-4 高频词汇」，没有资料也能直接生成
- **官方单元（可选）**：AP 等考试按官方大纲（如 College Board CED）列出单元，勾选范围生成
- **已有资料（可选）**：选一份之前保存的资料继续复习
- **上传 / 粘贴资料（可选）**：PDF、笔记照片、TXT/MD 或直接粘贴文字（最大 25MB），AI 结合你的资料生成；不需要资料也可以生成
- **附带练习题量 / 难度（可选）**：自动、不要、5 题或 10 题
- **Chatbox**：也可以什么都不填，直接说一句「帮我复习 AP Bio 光合作用，出 10 道题」，AI 自己理解主题、题量和要指南、卡片还是练习

生成结果包括结构化复习指南、关键术语、间隔重复记忆卡片和带讲解与错因分析的练习题。

## 功能

- **18 类考试**：学校课程、AP、SAT、ACT、TOEFL、IELTS、CET-4/6、中考、高考、考研英语、TEM-4/8、IB、A-Level/GCSE、GRE/GMAT、大学课程、自定义
- **练习与模拟考**：混合题型（选择/判断/填空/简答）、限时模拟、错题本、薄弱知识点强化、今日复习计划
- **真实听力**：AI 生成材料并分角色朗读，精听、听写、跟读；可上传自有音频（配听力稿出题）
- **口语练习**：真实录音、转写、AI 预估分与逐句纠正
- **写作批改**：29 个考试模板，逐句批注、分项预估分、修订版与第二稿对比
- **AI 导师**：可绑定资料提问，简单讲 / 举例 / 逐步讲 / 出题
- **账号**：Google 登录、邮箱+密码、学习者档案/PIN；分享码、学习小组、用户反馈
- **中英双语**：界面与 AI 生成内容跟随语言切换

> AI 生成内容与预估分数仅供参考，不是官方成绩，请与教材和老师要求核对。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | React 19 + Vite + Tailwind CSS 4，Cloudflare Pages 托管 |
| 后端 | Cloudflare Pages Functions（Workers），`server/actions.ts` 业务逻辑 |
| 数据库 | Cloudflare D1（SQLite）+ Drizzle ORM |
| AI | OpenAI 兼容接口（环境变量配置，密钥不进代码），Workers AI 回退 |
| 身份 | Google Identity Services ID token（服务端验签）、邮箱密码（PBKDF2 哈希）、档案 PIN |

推送 `main` 分支后 Cloudflare Pages 自动构建部署。

## 目录

```
src/          前端界面（App.tsx）、中英翻译表（i18n.ts）、官方单元数据（units.ts）
server/       actions.ts 业务逻辑、schema.ts 表结构、runtime.ts 适配层、worker.ts 入口
functions/    Pages Functions 路由（/api/*）
migrations/   D1 建表 SQL
public/       favicon、隐私政策、服务条款
```
