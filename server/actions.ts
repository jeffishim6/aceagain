import { defineAction, z, type ActionsModule, type Ctx } from "./runtime";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { extractText, getDocumentProxy} from "unpdf";
import * as schema from "./schema";
import { seedFor, type SeedResult } from "./seeds";

const MAX_SOURCE = 12000;
const clip = (s: string, n = MAX_SOURCE) => (s.length > n? s.slice(0, n): s);
const parseJson = <T,>(s: string, fallback: T): T => { try { return JSON.parse(s) as T;} catch { return fallback;}};

export const CATEGORY_KEYS = [
  "school", "ap", "sat", "act", "toefl", "ielts", "cet4", "cet6", "zhongkao", "gaokao",
  "kaoyan", "tem4", "tem8", "ib", "alevel", "gre_gmat", "university", "custom",
] as const;
const categoryEnum = z.enum(CATEGORY_KEYS);

const CATEGORY_LABEL: Record<string, string> = {
  school: "学校课程", ap: "AP 考试", sat: "SAT", act: "ACT", toefl: "TOEFL 托福", ielts: "IELTS 雅思",
  cet4: "大学英语四级 CET-4", cet6: "大学英语六级 CET-6", zhongkao: "中考", gaokao: "高考",
  kaoyan: "考研英语", tem4: "英语专业四级 TEM-4", tem8: "英语专业八级 TEM-8",
  ib: "IB", alevel: "A-Level / GCSE", gre_gmat: "GRE / GMAT", university: "大学课程", custom: "自定义考试",
};

function categoryContext(m: { category: string; subcategory: string; targetScore: string; subject: string }): string {
  const label = CATEGORY_LABEL[m.category] ?? m.category;
  const sub = m.subcategory || m.subject;
  const target = m.targetScore ? `学生目标分数：${m.targetScore}，难度与反馈请对标该目标。` : "";
  const rules: Record<string, string> = {
    school: "按学校课程考试复习组织：紧扣教材知识点、课堂重点与常见考法。",
    ap: "按 AP 考试组织：区分 MCQ（选择题）与 FRQ（自由作答题）；FRQ 用简答题形式，参考答案须列出评分标准（rubric）的得分点，讲解要指出如何拿到每一分；注意 AP 的题干风格、实验/材料分析与限时意识。",
    sat: "按 SAT 组织：Reading and Writing 注重证据定位、词汇语境、语法与修辞；Math 含代数、高等数学、问题解决与数据分析，部分题可用计算器。题目风格贴近 SAT，强调限时与排除法。",
    act: "按 ACT 组织：English（语法修辞）、Math、Reading、Science（图表与实验推理）、Writing（议论文）各 section 风格不同，强调速度与直接定位。",
    toefl: "按 TOEFL 托福组织：Reading 学术文章理解、Listening 讲座/对话、Speaking 独立与综合口语、Writing 综合与学术讨论写作。口语/写作用简答题文本作答，参考答案给出评分要点（内容、组织、语言）；本通用题目生成里若出现听力类题目，须标注「听力稿练习」并给出听力稿；真实音频听力在「听力口语」练习中生成。满分 120，单项 0-30。",
    ielts: "按 IELTS 雅思组织：Listening、Reading、Writing Task 1（图表/书信）与 Task 2（议论文）、Speaking Part 1/2/3。写作/口语用简答题文本作答，参考答案按 Band 描述（任务完成、连贯衔接、词汇、语法）给出要点与目标 Band 差距提示；本通用题目生成里听力类题目须标注「听力稿练习」；真实音频听力在「听力口语」练习中生成。Band 0-9。",
    cet4: "按大学英语四级 CET-4 真实题型组织：写作（短文）、听力（新闻、长对话、听力篇章）、阅读（选词填空、长篇阅读/信息匹配、仔细阅读）、翻译（汉译英段落）。总分 710。本通用题目生成里听力类题目须标注「听力稿练习」并给出听力稿，真实音频听力在「听力口语」练习中生成；写作/翻译用简答题文本作答，参考答案给出得分要点与常见扣分点；词汇题紧扣四级核心词汇。",
    cet6: "按大学英语六级 CET-6 真实题型组织：写作、听力（长对话、听力篇章、讲座/讲话）、阅读（选词填空、长篇阅读/信息匹配、仔细阅读）、翻译（汉译英段落，含中国文化/社会话题）。总分 710，难度高于四级。本通用题目生成里听力类题目须标注「听力稿练习」，真实音频听力在「听力口语」练习中生成；写作/翻译用简答题，参考答案列得分要点与高级表达替换。",
    zhongkao: "按中考组织：紧扣初中课标与本地中考常见题型（选择、填空、解答/作文），强调基础分不丢、规范答题步骤。",
    gaokao: "按高考组织：紧扣高中课标与高考命题风格，区分选择、填空、解答、作文等题型；讲解要指出得分步骤与规范表述，难度梯度贴近真题。",
    kaoyan: "按考研英语组织，区分英语一与英语二：完形填空、阅读理解、新题型（七选五/排序/小标题等）、翻译（英译汉）、写作（小作文书信/通知 + 大作文图画/图表）。总分 100。写作/翻译用简答题，参考答案给出评分要点与模板化表达提醒。",
    tem4: "按英语专业四级 TEM-4 组织：听写、听力理解、语言知识（语法词汇）、完形、阅读、写作。本通用题目生成里听力/听写类题目标注「听力稿练习」，真实音频听力在「听力口语」练习中生成；写作按专四评分标准给要点。",
    tem8: "按英语专业八级 TEM-8 组织：听力（讲座/访谈，真实音频在「听力口语」练习中生成）、阅读、语言运用、翻译（英译汉与汉译英）、写作。难度对标专八，翻译与写作参考答案列评分要点与地道表达。",
    ib: "按 IB 组织：注意 Paper 1/2、IA 与 TOK/EE 的评估方式，题目体现 IB 的探究与批判性思维，评分用 markscheme 要点说明。",
    alevel: "按 A-Level / GCSE 组织：区分 AS/A2 或 GCSE 各 Paper 风格，讲解对标 mark scheme 的得分点与 command words（explain/evaluate 等）。",
    gre_gmat: "按 GRE / GMAT 组织：GRE 含 Verbal（填空/阅读/等价）、Quant、Analytical Writing；GMAT 含 Quant、Verbal、Data Insights。强调逻辑推理、限时与自适应难度意识。",
    university: "按大学课程期末/期中考试组织：紧扣课程大纲、教授强调的重点与作业题型。",
    custom: "按学生自定义的考试组织：从资料本身推断题型与评分方式，并在讲解中说明依据。",
  };
  return `考试类别：${label}${sub ? ` · ${sub}` : ""}。${rules[m.category] ?? rules.custom}${target}`;
}

const guideSchema = z.object({
summary: z.string(),
sections: z.array(z.object({
heading: z.string(),
points: z.array(z.string()).min(1).max(8),
example: z.string(),
})).min(2).max(8),
keyTerms: z.array(z.object({ term: z.string(), definition: z.string()})).max(16),
flashcards: z.array(z.object({ front: z.string(), back: z.string(), topic: z.string()})).min(4).max(20),
});

const questionsSchema = z.object({
title: z.string(),
questions: z.array(z.object({
qtype: z.enum(["choice", "truefalse", "fill", "short"]),
stem: z.string(),
options: z.array(z.string()).max(4),
answerIndex: z.number().int().min(-1).max(3),
answerText: z.string(),
acceptableAnswers: z.array(z.string()).max(6),
explanation: z.string(),
mistakeAnalysis: z.string(),
topic: z.string(),
difficulty: z.enum(["基础", "中等", "挑战"]),
})).min(1).max(20),
});

type QuestionRow = typeof schema.questions.$inferSelect;
type MaterialRow = typeof schema.materials.$inferSelect;

const normalizeAnswer = (s: string) =>
s.toLowerCase().replace(/[\s，。、；：！？·,.!?;:'"“”‘’()（）[\]{}<>《》/\\|_-]+/g, "").trim();

function fillCorrect(answerText: string, acceptableJson: string, text: string): boolean {
const given = normalizeAnswer(text);
if (!given) return false;
const accepted = [answerText,...parseJson<string[]>(acceptableJson, [])].map(normalizeAnswer).filter(Boolean);
if (accepted.includes(given)) return true;
const numStr = text.replace(/[^0-9.\-]/g, "");
const givenNum = Number(numStr);
if (numStr!== "" && Number.isFinite(givenNum)) {
return accepted.some((a) => {
const n = Number(a.replace(/[^0-9.\-]/g, ""));
return Number.isFinite(n) && Math.abs(n - givenNum) <= Math.max(0.01, Math.abs(n) * 0.01);
});
}
return false;
}

const correctAnswerText = (q: QuestionRow): string => {
if (q.qtype === "fill" || q.qtype === "short") return q.answerText;
const opts = parseJson<string[]>(q.optionsJson, []);
return opts[q.answerIndex]?? "";
};

async function gradeShortAnswers(
ctx: Ctx,
items: { questionId: number; stem: string; reference: string; given: string}[],
): Promise<Map<number, { correct: boolean; feedback: string}>> {
const out = new Map<number, { correct: boolean; feedback: string}>();
const answered = items.filter((i) => i.given.trim());
for (const i of items) if (!i.given.trim()) out.set(i.questionId, { correct: false, feedback: "未作答。"});
if (!answered.length) return out;
try {
const result = await aiComplete(ctx, 
`请批改以下简答题。判断标准：抓住核心要点即算对，表述不同但意思正确也算对；只答对一部分或概念错误算错。每题给一句简短反馈。\n\n${answered.map((i) => `题目ID ${i.questionId}：${i.stem}\n参考答案：${i.reference}\n学生答案：${i.given}`).join("\n\n")}`,
{
schema: z.object({
results: z.array(z.object({ questionId: z.number().int(), correct: z.boolean(), feedback: z.string()})),
}),
system: "你是一位公正的阅卷老师，按要点给分。",
timeout_secs: 90,
},
);
for (const r of result.results) out.set(r.questionId, { correct: r.correct, feedback: r.feedback});
} catch {
for (const i of answered) out.set(i.questionId, { correct: fillCorrect(i.reference, "[]", i.given), feedback: ""});
}
for (const i of answered) if (!out.has(i.questionId)) out.set(i.questionId, { correct: false, feedback: ""});
return out;
}

const materialOut = z.object({
id: z.number(), title: z.string(), category: z.string(), subcategory: z.string(),
targetScore: z.string(), examDate: z.string().nullable(), subject: z.string(), level: z.string(),
sourceText: z.string(), fileMime: z.string().nullable(), fileName: z.string().nullable(),
fileUrl: z.string().nullable(), createdAt: z.string(),
guideCount: z.number(), cardCount: z.number(), setCount: z.number(), dueCardCount: z.number(),
});

const isDue = (dueAt: Date | null, now: number) =>!dueAt || dueAt.getTime() <= now;

async function materialToOut(ctx: Ctx, m: MaterialRow, counts?: { g: number; c: number; s: number; due: number}) {
return {
    id: m.id, title: m.title, category: m.category, subcategory: m.subcategory,
    targetScore: m.targetScore, examDate: m.examDate, subject: m.subject, level: m.level,
sourceText: m.sourceText, fileMime: m.fileMime, fileName: m.fileName,
fileUrl: m.fileBlobKey? await ctx.blobs.getUrl(m.fileBlobKey).catch(() => null): null,
createdAt: m.createdAt.toISOString(),
guideCount: counts?.g?? 0, cardCount: counts?.c?? 0, setCount: counts?.s?? 0, dueCardCount: counts?.due?? 0,
};
}

async function weakTopics(ctx: Ctx, profileId: number) {
const db = ctx.db<typeof schema>();
const rows = await db.select({ correct: schema.attempts.correct, topic: schema.questions.topic, subject: schema.questionSets.subject, category: schema.questionSets.category, materialId: schema.questionSets.materialId })
.from(schema.attempts)
.innerJoin(schema.questions, eq(schema.attempts.questionId, schema.questions.id))
.innerJoin(schema.questionSets, eq(schema.attempts.setId, schema.questionSets.id))
.where(eq(schema.attempts.profileId, profileId));
const map = new Map<string, { topic: string; subject: string; category: string; materialId: number | null; total: number; wrong: number }>();
for (const r of rows) {
const key = `${r.category}::${r.subject}::${r.topic}`;
    const cur = map.get(key) ?? { topic: r.topic, subject: r.subject, category: r.category, materialId: r.materialId, total: 0, wrong: 0 };
cur.total += 1; if (!r.correct) cur.wrong += 1;
if (r.materialId) cur.materialId = r.materialId;
map.set(key, cur);
}
return [...map.values()]
.map((t) => ({...t, accuracy: t.total? Math.round(((t.total - t.wrong) / t.total) * 100): 100}))
.sort((a, b) => b.wrong - a.wrong || a.accuracy - b.accuracy);
}

/* ---------------- Writing Studio ---------------- */

type WritingTemplate = {
  category: string; label: string; minutes: number; minWords: number; wordsLabel: string;
  taskNote: string; rubric: string; dimensions: string[];
};

const WRITING_TEMPLATES: Record<string, WritingTemplate> = {
  ielts_task1_academic: { category: "ielts", label: "IELTS Task 1 学术类（图表）", minutes: 20, minWords: 150, wordsLabel: "至少 150 词", taskNote: "描述图表/流程/地图的主要特征与趋势，必须有 overview 概括段，选取关键数据并做比较，不要写个人观点。", rubric: "按 IELTS 官方四项标准各给 Band 0-9（可 0.5）：Task Achievement（是否覆盖全部要点、overview 是否清晰、数据选取与比较）、Coherence & Cohesion（分段与衔接）、Lexical Resource（词汇范围与准确性，含数据描述词汇）、Grammatical Range & Accuracy（句式多样性与错误率）。总分取四项平均并按雅思规则取整到 0.5。字数不足 150 词须在 TA 中明显扣分并说明。", dimensions: ["Task Achievement", "Coherence & Cohesion", "Lexical Resource", "Grammatical Range & Accuracy"] },
  ielts_task1_general: { category: "ielts", label: "IELTS Task 1 培训类（书信）", minutes: 20, minWords: 150, wordsLabel: "至少 150 词", taskNote: "写一封书信，覆盖题目全部 bullet points，语气与收信人身份匹配（正式/半正式/非正式），有清晰的写信目的。", rubric: "按 IELTS 官方四项标准各给 Band 0-9（可 0.5）：Task Achievement（目的是否清楚、三个要点是否充分展开、语气是否恰当）、Coherence & Cohesion、Lexical Resource、Grammatical Range & Accuracy。总分取四项平均并取整到 0.5。", dimensions: ["Task Achievement", "Coherence & Cohesion", "Lexical Resource", "Grammatical Range & Accuracy"] },
  ielts_task2: { category: "ielts", label: "IELTS Task 2 议论文", minutes: 40, minWords: 250, wordsLabel: "至少 250 词", taskNote: "针对观点/问题写议论文，全程立场清晰，每个主体段一个中心论点并充分展开（解释+例子），结论回应题目。", rubric: "按 IELTS 官方四项标准各给 Band 0-9（可 0.5）：Task Response（是否完整回应题目各部分、立场是否全程一致、论点展开深度）、Coherence & Cohesion（段落逻辑与衔接手段的自然程度）、Lexical Resource（话题词汇、搭配、拼写）、Grammatical Range & Accuracy（复杂句比例与无错误句比例）。总分取四项平均并按雅思规则取整到 0.5。字数不足 250 词须明显扣分。", dimensions: ["Task Response", "Coherence & Cohesion", "Lexical Resource", "Grammatical Range & Accuracy"] },
  toefl_integrated: { category: "toefl", label: "TOEFL Integrated Writing 综合写作", minutes: 20, minWords: 150, wordsLabel: "150-225 词", taskNote: "先读短文再听讲座，写摘要说明讲座如何回应/反驳阅读中的观点，不要加入个人意见。", rubric: "按 TOEFL 综合写作 0-5 分标准：内容完整度（阅读要点与讲座对应反驳是否齐全准确）、组织结构（对应关系是否清楚）、语言运用（句式与词汇、错误对理解的影响）。给出 0-5 分（可 0.5）及换算到单项 0-30 的大致区间。", dimensions: ["内容完整度 Content", "组织结构 Organization", "语言运用 Language Use"] },
  toefl_academic_discussion: { category: "toefl", label: "TOEFL Academic Discussion 学术讨论", minutes: 10, minWords: 100, wordsLabel: "至少 100 词", taskNote: "在教授问题与两位同学观点之后发表自己的看法并充分展开理由，可回应同学观点。", rubric: "按 TOEFL Academic Discussion 0-5 分标准：任务完成（是否切题贡献新观点）、展开深度（理由与例子是否具体）、语言运用（句式多样性、词汇、语法准确性）。给出 0-5 分（可 0.5）及换算到单项 0-30 的大致区间。", dimensions: ["任务完成 Task", "展开深度 Elaboration", "语言运用 Language Use"] },
  cet4_writing: { category: "cet4", label: "CET-4 四级写作", minutes: 30, minWords: 120, wordsLabel: "120-180 词", taskNote: "根据题目/提纲/图表写短文，紧扣主题，结构完整（引言-主体-结论），观点明确。", rubric: "按四级写作 15 分制五档评分（14-15/11-13/8-10/5-7/1-4）：内容切题与完整性、结构与衔接、语言准确性与词汇句式。给出 15 分制预估分与档次，并说明离上一档差什么。", dimensions: ["内容 Content", "结构 Organization", "语言 Language"] },
  cet4_translation: { category: "cet4", label: "CET-4 四级汉译英翻译", minutes: 30, minWords: 80, wordsLabel: "译文约 100-140 词", taskNote: "把中文段落译成英文，准确传达原意，处理好文化负载词、长句拆分与时态语态。题目区放中文原文，作文区写英文译文。", rubric: "按四级翻译 15 分制五档评分：准确性（信息完整、无漏译误译）、流畅度（句式自然、衔接）、语言规范（语法、拼写、搭配）。逐句对照原文指出漏译/误译。给出 15 分制预估分与档次。", dimensions: ["准确性 Accuracy", "流畅度 Fluency", "语言规范 Language"] },
  cet6_writing: { category: "cet6", label: "CET-6 六级写作", minutes: 30, minWords: 150, wordsLabel: "150-200 词", taskNote: "根据题目/名言/图表写议论文，论证有深度，词汇句式达到六级水平。", rubric: "按六级写作 15 分制五档评分（14-15/11-13/8-10/5-7/1-4）：内容与论证深度、结构衔接、语言（高级词汇、复杂句、准确性）。给出 15 分制预估分与档次。", dimensions: ["内容与论证 Content", "结构 Organization", "语言 Language"] },
  cet6_translation: { category: "cet6", label: "CET-6 六级汉译英翻译", minutes: 30, minWords: 110, wordsLabel: "译文约 130-180 词", taskNote: "把中文段落（常含中国文化/社会话题）译成英文。题目区放中文原文，作文区写英文译文。", rubric: "按六级翻译 15 分制五档评分：准确性、流畅度、语言规范，特别检查文化负载词译法与长难句处理。逐句对照原文。给出 15 分制预估分与档次。", dimensions: ["准确性 Accuracy", "流畅度 Fluency", "语言规范 Language"] },
  gaokao_applied: { category: "gaokao", label: "高考英语应用文", minutes: 20, minWords: 70, wordsLabel: "约 80 词", taskNote: "书信/通知/投稿等应用文：格式正确、要点齐全、语气得体、语言准确得体。", rubric: "按高考英语应用文 15 分五档评分：要点覆盖与格式、内容充实与逻辑、语言准确性与得体性。给出 15 分制预估分与档次。", dimensions: ["要点与格式", "内容与逻辑", "语言准确得体"] },
  gaokao_continuation: { category: "gaokao", label: "高考英语读后续写", minutes: 40, minWords: 130, wordsLabel: "约 150 词（两段）", taskNote: "根据所给短文与两段段首句续写两段，情节合理、与原文衔接、人物情感与主题一致，语言丰富。题目区放原文与段首句，作文区写续写部分。", rubric: "按高考读后续写 25 分五档评分：情节衔接与合理性（与原文及段首句的呼应）、内容丰富度与情感推进、语言准确性与多样性（动作/心理描写、句式变化）、结构连贯。给出 25 分制预估分与档次。", dimensions: ["情节衔接", "内容丰富度", "语言质量", "结构连贯"] },
  zhongkao_english: { category: "zhongkao", label: "中考英语作文", minutes: 25, minWords: 70, wordsLabel: "80-100 词", taskNote: "根据提示写短文，要点齐全，时态正确，句子完整，适当使用连接词。", rubric: "按中考英语作文常见 15 分制评分（各地满分不同，在总评中说明）：要点完整、语言准确（时态/拼写/句式）、结构与衔接。给出预估分与档次。", dimensions: ["要点完整", "语言准确", "结构衔接"] },
  kaoyan1_small: { category: "kaoyan", label: "考研英语一小作文", minutes: 15, minWords: 90, wordsLabel: "约 100 词", taskNote: "书信/通知/纪要等应用文，格式规范，要点齐全，语域正式。", rubric: "按考研英语一小作文 10 分五档评分：格式与要点、内容组织、语言准确性与语域。给出 10 分制预估分与档次。", dimensions: ["格式与要点", "内容组织", "语言与语域"] },
  kaoyan1_big: { category: "kaoyan", label: "考研英语一大作文（图画）", minutes: 35, minWords: 160, wordsLabel: "160-200 词", taskNote: "描述图画、阐释寓意、发表评论，三段式结构，观点明确。题目区描述图画内容。", rubric: "按考研英语一大作文 20 分五档评分：图画描述与寓意阐释、论证与结构、语言（词汇句式准确性与多样性）。给出 20 分制预估分与档次，提醒模板化表达的风险。", dimensions: ["描述与寓意", "论证结构", "语言质量"] },
  kaoyan2_small: { category: "kaoyan", label: "考研英语二小作文", minutes: 15, minWords: 90, wordsLabel: "约 100 词", taskNote: "书信/通知等应用文，格式规范，要点齐全。", rubric: "按考研英语二小作文 10 分五档评分：格式与要点、内容组织、语言准确性。给出 10 分制预估分与档次。", dimensions: ["格式与要点", "内容组织", "语言准确"] },
  kaoyan2_big: { category: "kaoyan", label: "考研英语二大作文（图表）", minutes: 30, minWords: 140, wordsLabel: "约 150 词", taskNote: "描述图表数据、分析原因、给出评论/建议。题目区给出图表数据描述。", rubric: "按考研英语二大作文 15 分五档评分：数据描述准确性、原因分析与评论、语言质量。给出 15 分制预估分与档次。", dimensions: ["数据描述", "分析评论", "语言质量"] },
  tem4_writing: { category: "tem4", label: "TEM-4 专四写作", minutes: 45, minWords: 180, wordsLabel: "约 200 词", taskNote: "根据材料/话题写议论文，观点明确，论证充分，语言达到专四水平。", rubric: "按专四写作 20 分评分：内容与论证、结构衔接、语言准确性与词汇句式。给出 20 分制预估分。", dimensions: ["内容论证", "结构衔接", "语言质量"] },
  tem8_writing: { category: "tem8", label: "TEM-8 专八写作", minutes: 45, minWords: 280, wordsLabel: "约 300 词", taskNote: "根据材料写议论文，体现批判性思维，论证严密，语言地道。", rubric: "按专八写作 20 分评分：思想深度与论证、结构、语言地道性与准确性。给出 20 分制预估分。", dimensions: ["思想与论证", "结构", "语言地道性"] },
  ap_lang_synthesis: { category: "ap", label: "AP Lang Synthesis 综合论证", minutes: 40, minWords: 300, wordsLabel: "建议 350-550 词", taskNote: "综合至少 3 个来源材料形成自己的论点并引用来源（Source A/B…），不是逐个总结材料。题目区含来源材料摘要。", rubric: "按 AP English Language 0-6 分 rubric：Thesis 0-1（可辩驳的论点）、Evidence & Commentary 0-4（证据选取、引用规范、分析如何支撑论点）、Sophistication 0-1（复杂性/修辞效果）。逐项给分并说明每分得失。", dimensions: ["Thesis (0-1)", "Evidence & Commentary (0-4)", "Sophistication (0-1)"] },
  ap_lang_rhetorical: { category: "ap", label: "AP Lang Rhetorical Analysis 修辞分析", minutes: 40, minWords: 300, wordsLabel: "建议 350-550 词", taskNote: "分析作者如何用修辞选择（措辞、结构、诉求等）实现目的，紧扣文本证据与效果，不要只罗列手法。", rubric: "按 AP English Language 0-6 分 rubric：Thesis 0-1、Evidence & Commentary 0-4（文本证据与对修辞效果的分析深度）、Sophistication 0-1。逐项给分并说明得失。", dimensions: ["Thesis (0-1)", "Evidence & Commentary (0-4)", "Sophistication (0-1)"] },
  ap_lang_argument: { category: "ap", label: "AP Lang Argument 议论文", minutes: 40, minWords: 300, wordsLabel: "建议 350-550 词", taskNote: "就论题表明立场，用历史/文学/个人/时事证据论证，处理反方观点并体现复杂性。", rubric: "按 AP English Language 0-6 分 rubric：Thesis 0-1（可辩驳立场）、Evidence & Commentary 0-4（证据相关性与分析链条）、Sophistication 0-1（复杂性、让步反驳、风格）。逐项给分并说明每分得失。", dimensions: ["Thesis (0-1)", "Evidence & Commentary (0-4)", "Sophistication (0-1)"] },
  ap_lit_essay: { category: "ap", label: "AP Literature 文学分析", minutes: 40, minWords: 300, wordsLabel: "建议 350-550 词", taskNote: "分析文学作品中作者的选择如何塑造意义，紧扣文本细节。", rubric: "按 AP English Literature 0-6 分 rubric：Thesis 0-1、Evidence & Commentary 0-4、Sophistication 0-1。逐项给分。", dimensions: ["Thesis (0-1)", "Evidence & Commentary (0-4)", "Sophistication (0-1)"] },
  ap_history_dbq: { category: "ap", label: "AP History DBQ 材料论证", minutes: 60, minWords: 400, wordsLabel: "建议 450-700 词", taskNote: "用所给史料（至少 6 份）+ 外部知识论证历史问题，含 contextualization 与 sourcing 分析。题目区含史料摘要。", rubric: "按 AP 历史 DBQ 0-7 分 rubric：Thesis 0-1、Contextualization 0-1、Evidence 0-3（史料运用 0-2 + 外部证据 0-1）、Analysis & Reasoning 0-2（sourcing、复杂性）。逐项给分并说明得失。", dimensions: ["Thesis (0-1)", "Contextualization (0-1)", "Evidence (0-3)", "Analysis & Reasoning (0-2)"] },
  ap_history_leq: { category: "ap", label: "AP History LEQ 长论述", minutes: 40, minWords: 350, wordsLabel: "建议 400-600 词", taskNote: "用具体史实论证历史问题，体现因果/比较/延续变化等历史思维。", rubric: "按 AP 历史 LEQ 0-6 分 rubric：Thesis 0-1、Contextualization 0-1、Evidence 0-2、Analysis & Reasoning 0-2。逐项给分。", dimensions: ["Thesis (0-1)", "Contextualization (0-1)", "Evidence (0-2)", "Analysis & Reasoning (0-2)"] },
  ap_history_saq: { category: "ap", label: "AP History SAQ 简答", minutes: 15, minWords: 90, wordsLabel: "每问 2-4 句", taskNote: "逐问简答，用具体史实支撑，不需要引言结论。", rubric: "按 AP 历史 SAQ 0-3 分（每问 1 分）：是否准确回应、史实是否具体相关。逐问给分。", dimensions: ["Part A (0-1)", "Part B (0-1)", "Part C (0-1)"] },
  ib_essay: { category: "ib", label: "IB 论文（Paper/IA 风格）", minutes: 60, minWords: 400, wordsLabel: "按科目要求", taskNote: "按 IB 探究与批判性思维要求写作，论点清晰，证据与分析平衡，引用规范。", rubric: "按 IB 常见评估维度：知识与理解、分析与评价、结构与表达、学术规范。给出等级 1-7 的预估区间并说明依据。", dimensions: ["知识与理解", "分析与评价", "结构与表达"] },
  alevel_essay: { category: "alevel", label: "A-Level / GCSE 论文", minutes: 45, minWords: 350, wordsLabel: "按 Paper 要求", taskNote: "紧扣 command word（explain/evaluate 等），用 mark scheme 得分点组织论证与评价。", rubric: "按 A-Level mark scheme 的 AO 维度（知识理解、应用分析、评价）与 Level 描述给预估等级（如 A/B/C 区间）并指出升档关键。", dimensions: ["AO1 知识理解", "AO2 应用分析", "AO3 评价"] },
  gre_awa: { category: "gre_gmat", label: "GRE Analytical Writing (Issue)", minutes: 30, minWords: 350, wordsLabel: "建议 400-600 词", taskNote: "对论题表明立场并用理由与例子论证，考虑复杂性与反方。", rubric: "按 GRE AWA 0-6 分整体评分：论点清晰度、论证深度与例子质量、组织衔接、语言控制。给出 0-6 预估分（可 0.5）。", dimensions: ["论点与论证", "组织衔接", "语言控制"] },
  school_essay: { category: "school", label: "学校作文（语文/英语）", minutes: 45, minWords: 300, wordsLabel: "按老师要求", taskNote: "按学校作文要求写作：审题立意、结构完整、内容充实、语言流畅。中文作文按字数、英文按词数统计。", rubric: "按学校作文常见维度评分（满分 100 预估）：审题立意、内容充实、结构条理、语言表达。给出预估分区间与档次。", dimensions: ["审题立意", "内容", "结构", "语言表达"] },
  custom: { category: "custom", label: "自定义写作 / 自定义 rubric", minutes: 40, minWords: 150, wordsLabel: "自定义", taskNote: "按学生提供的题目与评分标准批改；没有 rubric 时按内容、结构、语言三维度批改并说明。", rubric: "优先严格按学生提供的自定义 rubric 逐项给分；未提供时按内容、结构、语言三维度各给百分制预估。", dimensions: ["内容", "结构", "语言"] },
};

const WRITING_ERROR_TAGS = [
  "语法-时态", "语法-主谓一致", "语法-冠词", "语法-介词", "语法-句式结构", "语法-非谓语/从句",
  "拼写与标点", "词汇搭配", "词汇重复/基础词", "中式表达", "衔接与连贯", "段落结构",
  "论点与证据", "审题偏题", "格式规范", "其他",
];

const writingFeedbackSchema = z.object({
  scoreLabel: z.string(),
  scoreRange: z.string(),
  scoreValue: z.number(),
  scoreMax: z.number().positive(),
  targetGap: z.string(),
  summary: z.string(),
  topIssues: z.array(z.object({ title: z.string(), detail: z.string() })).max(3),
  dimensions: z.array(z.object({
    name: z.string(), scoreLabel: z.string(), scoreValue: z.number(), maxValue: z.number().positive(), comment: z.string(),
  })).min(1).max(6),
  annotations: z.array(z.object({
    original: z.string(), issueType: z.string(), severity: z.enum(["高", "中", "低"]),
    corrected: z.string(), explanationZh: z.string(), explanationEn: z.string(), alternative: z.string(),
  })).max(14),
  structure: z.object({
    thesis: z.string(), thesisComment: z.string(),
    paragraphs: z.array(z.object({
      role: z.string(), topicSentence: z.string(), comment: z.string(), logicGap: z.string(),
    })).max(10),
    argumentChain: z.string(), overallComment: z.string(),
  }),
  vocab: z.object({
    repeated: z.array(z.object({ word: z.string(), suggestion: z.string() })).max(8),
    upgrades: z.array(z.object({ original: z.string(), better: z.string(), note: z.string() })).max(8),
    collocations: z.array(z.string()).max(8),
    sentenceVariety: z.string(),
  }),
  revisedVersion: z.string(),
  modelEssay: z.string(),
  modelNotes: z.string(),
  outlineSuggestion: z.array(z.string()).max(8),
  evidenceIdeas: z.array(z.string()).max(6),
  connectors: z.array(z.object({ phrase: z.string(), use: z.string() })).max(8),
  microDrills: z.array(z.object({
    type: z.string(), instruction: z.string(), question: z.string(), answer: z.string(), explanation: z.string(),
  })).max(6),
  errorTags: z.array(z.object({ tag: z.string(), count: z.number().int().min(1) })).max(10),
  nextFocus: z.string(),
});
type WritingFeedback = z.infer<typeof writingFeedbackSchema>;

const EMPTY_WRITING_FEEDBACK: WritingFeedback = {
  scoreLabel: "", scoreRange: "", scoreValue: 0, scoreMax: 1, targetGap: "", summary: "",
  topIssues: [], dimensions: [], annotations: [],
  structure: { thesis: "", thesisComment: "", paragraphs: [], argumentChain: "", overallComment: "" },
  vocab: { repeated: [], upgrades: [], collocations: [], sentenceVariety: "" },
  revisedVersion: "", modelEssay: "", modelNotes: "", outlineSuggestion: [], evidenceIdeas: [],
  connectors: [], microDrills: [], errorTags: [], nextFocus: "",
};

function countWords(text: string): number {
  const en = text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g)?.length ?? 0;
  const zh = text.match(/[一-鿿]/g)?.length ?? 0;
  return en + zh;
}

async function writingCardMaterialId(ctx: Ctx, profileId: number, boundMaterialId: number | null): Promise<number> {
  if (boundMaterialId) return boundMaterialId;
  const db = ctx.db<typeof schema>();
  const saved = await getSetting(ctx, `writingCardMaterialId:${profileId}`);
  if (saved) {
    const [m] = await db.select().from(schema.materials).where(eq(schema.materials.id, Number(saved)));
    if (m) return m.id;
  }
  const [row] = await db.insert(schema.materials).values({
    profileId,
    title: "写作表达积累", category: "custom", subcategory: "写作", subject: "写作",
    sourceText: "这里自动收集你在写作批改中加入记忆卡片的高价值表达与反复出错的语法点。在「写作」页批改后点「加入记忆卡片」即可添加；卡片会按间隔重复出现在今日复习中。",
  }).returning();
  if (!row) throw new Error("创建表达积累资料失败，请重试。");
  const value = String(row.id);
  if (saved === null) await db.insert(schema.settings).values({ key: `writingCardMaterialId:${profileId}`, value });
  else await db.update(schema.settings).set({ value }).where(eq(schema.settings.key, `writingCardMaterialId:${profileId}`));
  return row.id;
}

async function getSetting(ctx: Ctx, key: string): Promise<string | null> {
const db = ctx.db<typeof schema>();
const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, key));
return row?.value?? null;
}


/* ---------------- Profiles / account / sharing ---------------- */

type ProfileRow = typeof schema.profiles.$inferSelect;
type ShareRow = typeof schema.shares.$inferSelect;

const GUEST_SAVE_MSG = "游客模式不能保存数据。请先在「我的」里创建或选择一个学习者档案，再继续。";

function viewerKey(ctx: Ctx): string {
  const v = ctx.viewer;
  if (!v) return "owner";
  if (v.source === "peer") return `peer:${v.museId}`;
  if (v.source === "local") {
    if (v.onBehalfOf) return `peer:${v.onBehalfOf.museId}`;
    return "owner";
  }
  return `share:${v.shareId}`;
}

function viewerKind(ctx: Ctx): "owner" | "peer" | "guest" {
  const k = viewerKey(ctx);
  if (k === "owner") return "owner";
  if (k.startsWith("peer:")) return "peer";
  return "guest";
}

async function setSetting(ctx: Ctx, key: string, value: string) {
  const db = ctx.db<typeof schema>();
  const existing = await getSetting(ctx, key);
  if (existing === null) await db.insert(schema.settings).values({ key, value });
  else await db.update(schema.settings).set({ value }).where(eq(schema.settings.key, key));
}

async function ownProfiles(ctx: Ctx): Promise<ProfileRow[]> {
  const db = ctx.db<typeof schema>();
  return db.select().from(schema.profiles)
    .where(eq(schema.profiles.ownerKey, viewerKey(ctx)))
    .orderBy(asc(schema.profiles.id));
}

/** Active learner profile for this viewer, or null in guest mode. */
async function activeProfile(ctx: Ctx): Promise<ProfileRow | null> {
  const db = ctx.db<typeof schema>();
  const key = viewerKey(ctx);
  const saved = await getSetting(ctx, `activeProfile:${key}`);
  if (saved === "guest") return null;
  if (saved) {
    const [p] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, Number(saved)));
    if (p && p.ownerKey === key) return p;
  }
  const mine = await ownProfiles(ctx);
  return mine[0] ?? null;
}

async function requireProfile(ctx: Ctx): Promise<ProfileRow> {
  const p = await activeProfile(ctx);
  if (!p) throw new Error(GUEST_SAVE_MSG);
  return p;
}

/* ---- Admin identity: env ADMIN_EMAILS, server-side verified ---- */
function adminEmails(ctx: Ctx): string[] {
  return (ctx.env.ADMIN_EMAILS || "jeffrey696909@gmail.com")
    .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}
function isAdminProfile(ctx: Ctx, profile: ProfileRow | null): boolean {
  if (!profile) return false;
  const list = adminEmails(ctx);
  return [profile.email, profile.googleEmail].some((e) => e && list.includes(e.toLowerCase()));
}

/* ---- Per-person daily AI quota (20 generations/day, admin unlimited) ---- */
export const AI_DAILY_LIMIT = 20;
function todayKey(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
}
async function aiQuotaUsed(ctx: Ctx, profile: ProfileRow | null): Promise<number> {
  const who = profile ? `p${profile.id}` : viewerKey(ctx);
  return Number(await getSetting(ctx, `aiQuota:${todayKey()}:${who}`) ?? 0) || 0;
}
/** All AI generation goes through here: counts per profile (fallback per
 * browser), enforces the daily limit server-side, admin exempt. */
async function aiComplete<S extends z.ZodType>(
  ctx: Ctx, prompt: string,
  options: { schema: S; system?: string; images?: { dataBase64: string; mimeType: string; filename?: string }[]; timeout_secs?: number },
): Promise<z.output<S>> {
  const profile = await activeProfile(ctx);
  if (isAdminProfile(ctx, profile)) return ctx.inference.complete(prompt, options);
  const who = profile ? `p${profile.id}` : viewerKey(ctx);
  const key = `aiQuota:${todayKey()}:${who}`;
  const used = Number(await getSetting(ctx, key) ?? 0) || 0;
  if (used >= AI_DAILY_LIMIT) {
    throw new Error(`今天的 AI 生成次数已用完（每人每天 ${AI_DAILY_LIMIT} 次）。明天会自动恢复；已生成的资料、卡片和错题都可以继续复习。`);
  }
  await setSetting(ctx, key, String(used + 1));
  try {
    return await aiComplete(ctx, prompt, options);
  } catch (e) {
    await setSetting(ctx, key, String(used)).catch(() => undefined);
    throw e;
  }
}

/* ---- Hot-topic cache: identical topic requests reuse prior AI output ---- */
type TopicResult = SeedResult;
async function topicCacheKey(parts: (string | number)[]): Promise<string> {
  const norm = parts.map((p) => String(p).trim().toLowerCase().replace(/\s+/g, " ")).join("|");
  return `topicCache:${await sha256Hex(norm)}`;
}
async function readTopicCache(ctx: Ctx, key: string): Promise<TopicResult | null> {
  const raw = await getSetting(ctx, key);
  if (!raw) return null;
  try { return JSON.parse(raw) as TopicResult; } catch { return null; }
}
async function writeTopicCache(ctx: Ctx, key: string, result: TopicResult) {
  const raw = JSON.stringify(result);
  if (raw.length < 90000) await setSetting(ctx, key, raw).catch(() => undefined);
}

async function setActiveProfile(ctx: Ctx, profileId: number | null) {
  await setSetting(ctx, `activeProfile:${viewerKey(ctx)}`, profileId === null ? "guest" : String(profileId));
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const randomHex = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return hex(new Uint8Array(digest));
}

/** Salted, iterated SHA-256 for the short profile PIN (never stored in plain text). */
async function hashPin(pin: string, salt: string): Promise<string> {
  let value = `${salt}:${pin}`;
  for (let i = 0; i < 5000; i++) value = await sha256Hex(value);
  return value;
}

async function verifyPin(ctx: Ctx, profile: ProfileRow, pin: string): Promise<void> {
  if (!profile.pinHash || !profile.pinSalt) return;
  const db = ctx.db<typeof schema>();
  if (profile.pinLockedUntil && profile.pinLockedUntil.getTime() > Date.now()) {
    const mins = Math.max(1, Math.ceil((profile.pinLockedUntil.getTime() - Date.now()) / 60000));
    throw new Error(`PIN 输入错误次数过多，已暂时锁定，请 ${mins} 分钟后再试。`);
  }
  const ok = (await hashPin(pin, profile.pinSalt)) === profile.pinHash;
  if (!ok) {
    const fails = profile.pinFailCount + 1;
    await db.update(schema.profiles).set({
      pinFailCount: fails,
      pinLockedUntil: fails >= 5 ? new Date(Date.now() + 5 * 60000) : null,
    }).where(eq(schema.profiles.id, profile.id));
    throw new Error(fails >= 5 ? "PIN 不正确，错误次数过多，已锁定 5 分钟。" : "PIN 不正确，无法进入该档案。");
  }
  if (profile.pinFailCount) {
    await db.update(schema.profiles).set({ pinFailCount: 0, pinLockedUntil: null })
      .where(eq(schema.profiles.id, profile.id));
  }
}


/* ---- Email + password login ----
   Coexists with Google sign-in and PIN profiles: an email account is just a
   learner profile with email + passwordHash set. Signing in rebinds the
   profile to this browser (ownerKey) exactly like Google login, and issues
   a session token (auth_sessions) so the login can be restored on reload.
   No verification / password-reset email is sent yet (no mail service);
   profiles.email_verified_at is reserved for that future flow. */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const normalizeEmail = (email: string) => email.trim().toLowerCase();
const EMAIL_LOGIN_ERR = "邮箱或密码不正确。";

function assertEmailFormat(email: string) {
  if (!EMAIL_RE.test(email) || email.length > 254) {
    throw new Error("邮箱格式不正确，请检查后重试。");
  }
}
function assertPasswordStrength(password: string) {
  if (password.length < 8) throw new Error("密码至少需要 8 位。");
  if (password.length > 128) throw new Error("密码太长，请控制在 128 位以内。");
}

const PBKDF2_ITERATIONS = 60000;
async function pbkdf2Hex(password: string, saltHex: string, iterations: number): Promise<string> {
  const salt = new Uint8Array(saltHex.match(/.{2}/g)!.map((b) => parseInt(b, 16)));
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256,
  );
  return hex(new Uint8Array(bits));
}
/** Salted PBKDF2-SHA256, stored as pbkdf2-sha256$<iter>$<salt>$<hash>. */
async function hashPassword(password: string): Promise<string> {
  const salt = randomHex(16);
  const hash = await pbkdf2Hex(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${salt}$${hash}`;
}
async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) {
    // Spend comparable time so timing does not reveal account existence.
    await pbkdf2Hex(password, "0".repeat(32), PBKDF2_ITERATIONS).catch(() => "");
    return false;
  }
  const [scheme, iterStr, salt, expected] = stored.split("$");
  if (scheme !== "pbkdf2-sha256" || !salt || !expected) return false;
  const actual = await pbkdf2Hex(password, salt, Number(iterStr) || PBKDF2_ITERATIONS);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

async function findProfileByEmail(ctx: Ctx, email: string): Promise<ProfileRow | null> {
  const db = ctx.db<typeof schema>();
  const [row] = await db.select().from(schema.profiles)
    .where(sql`lower(${schema.profiles.email}) = ${email}`);
  return row ?? null;
}
async function findGoogleProfileByEmail(ctx: Ctx, email: string): Promise<ProfileRow | null> {
  const db = ctx.db<typeof schema>();
  const [row] = await db.select().from(schema.profiles)
    .where(sql`lower(${schema.profiles.googleEmail}) = ${email}`);
  return row ?? null;
}

/** Bind profile to this browser, make it active, issue a session token. */
async function startEmailSession(ctx: Ctx, profile: ProfileRow): Promise<{ profile: ProfileRow; sessionToken: string }> {
  const db = ctx.db<typeof schema>();
  let current = profile;
  if (profile.ownerKey !== viewerKey(ctx)) {
    const [row] = await db.update(schema.profiles)
      .set({ ownerKey: viewerKey(ctx), updatedAt: new Date() })
      .where(eq(schema.profiles.id, profile.id)).returning();
    if (row) current = row;
  }
  const sessionToken = randomHex(32);
  await db.insert(schema.authSessions).values({
    tokenHash: await sha256Hex(sessionToken), profileId: current.id, kind: "email",
    expiresAt: new Date(Date.now() + 30 * 86400000),
  });
  await setActiveProfile(ctx, current.id);
  return { profile: current, sessionToken };
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function randomCode(groups: number, perGroup = 4): string {
  const bytes = crypto.getRandomValues(new Uint8Array(groups * perGroup));
  const chars = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length] ?? "A");
  const parts: string[] = [];
  for (let i = 0; i < groups; i++) parts.push(chars.slice(i * perGroup, (i + 1) * perGroup).join(""));
  return parts.join("-");
}
const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
const codeHash = (code: string) => sha256Hex(`code:${normalizeCode(code)}`);

type PrivacyPrefs = { defaultSharePermission: string; showProgressInGroups: boolean; allowGroupLeaderboard: boolean };
const privacyOf = (p: ProfileRow): PrivacyPrefs => ({
  defaultSharePermission: "view", showProgressInGroups: false, allowGroupLeaderboard: false,
  ...parseJson<Partial<PrivacyPrefs>>(p.privacyJson, {}),
});

async function profileOut(ctx: Ctx, p: ProfileRow) {
  return {
    id: p.id, name: p.name, color: p.color, category: p.category, targetScore: p.targetScore,
    examDate: p.examDate, language: p.language, privacy: privacyOf(p),
    hasPin: !!p.pinHash, isDefault: p.isDefault === 1,
    email: p.email, hasPassword: !!p.passwordHash,
    googleEmail: p.googleEmail, googleName: p.googleName,
    googleAvatarUrl: p.googleAvatarBlobKey
      ? await ctx.blobs.getUrl(p.googleAvatarBlobKey).catch(() => null) : null,
    createdAt: p.createdAt.toISOString(),
  };
}
const profileOutSchema = z.object({
  id: z.number(), name: z.string(), color: z.string(), category: z.string(), targetScore: z.string(),
  examDate: z.string().nullable(), language: z.string(),
  privacy: z.object({
    defaultSharePermission: z.string(), showProgressInGroups: z.boolean(), allowGroupLeaderboard: z.boolean(),
  }),
  hasPin: z.boolean(), isDefault: z.boolean(),
  email: z.string().nullable(), hasPassword: z.boolean(),
  googleEmail: z.string().nullable(), googleName: z.string().nullable(),
  googleAvatarUrl: z.string().nullable(), createdAt: z.string(),
});

const DATA_TABLES = [
  schema.materials, schema.guides, schema.flashcards, schema.questionSets, schema.questions,
  schema.attempts, schema.tutorMessages, schema.studySessions, schema.listeningMaterials,
  schema.speakingAttempts, schema.writingDrafts, schema.writingAttempts,
] as const;

/** Move every data row from one profile to another (merge), then remove the source profile. */
async function mergeProfileData(ctx: Ctx, sourceId: number, targetId: number) {
  const db = ctx.db<typeof schema>();
  for (const table of DATA_TABLES) {
    await db.update(table).set({ profileId: targetId }).where(eq(table.profileId, sourceId));
  }
  await db.update(schema.shares).set({ ownerProfileId: targetId }).where(eq(schema.shares.ownerProfileId, sourceId));
  // group memberships: keep target's role if both are members
  const sourceMemberships = await db.select().from(schema.groupMembers)
    .where(eq(schema.groupMembers.profileId, sourceId));
  for (const m of sourceMemberships) {
    const [existing] = await db.select().from(schema.groupMembers)
      .where(eq(schema.groupMembers.groupId, m.groupId));
    const targetMember = (await db.select().from(schema.groupMembers)
      .where(eq(schema.groupMembers.profileId, targetId))).some((x) => x.groupId === m.groupId);
    void existing;
    if (targetMember) await db.delete(schema.groupMembers).where(eq(schema.groupMembers.id, m.id));
    else await db.update(schema.groupMembers).set({ profileId: targetId }).where(eq(schema.groupMembers.id, m.id));
  }
  await db.update(schema.studyGroups).set({ ownerProfileId: targetId }).where(eq(schema.studyGroups.ownerProfileId, sourceId));
  await db.update(schema.groupItems).set({ createdByProfileId: targetId }).where(eq(schema.groupItems.createdByProfileId, sourceId));
  await db.update(schema.groupComments).set({ profileId: targetId }).where(eq(schema.groupComments.profileId, sourceId));
  const goal = await getSetting(ctx, `examGoal:${sourceId}`);
  if (goal && !(await getSetting(ctx, `examGoal:${targetId}`))) await setSetting(ctx, `examGoal:${targetId}`, goal);
  await db.delete(schema.settings).where(eq(schema.settings.key, `examGoal:${sourceId}`));
  await db.delete(schema.settings).where(eq(schema.settings.key, `writingCardMaterialId:${sourceId}`));
  await db.delete(schema.profiles).where(eq(schema.profiles.id, sourceId));
}

/** Delete a profile and all of its data, including stored files. */
async function deleteProfileData(ctx: Ctx, profileId: number) {
  const db = ctx.db<typeof schema>();
  const [mats, listening, speaking, profile] = await Promise.all([
    db.select().from(schema.materials).where(eq(schema.materials.profileId, profileId)),
    db.select().from(schema.listeningMaterials).where(eq(schema.listeningMaterials.profileId, profileId)),
    db.select().from(schema.speakingAttempts).where(eq(schema.speakingAttempts.profileId, profileId)),
    db.select().from(schema.profiles).where(eq(schema.profiles.id, profileId)),
  ]);
  for (const m of mats) if (m.fileBlobKey) await ctx.blobs.delete(m.fileBlobKey).catch(() => undefined);
  for (const l of listening) if (l.audioBlobKey) await ctx.blobs.delete(l.audioBlobKey).catch(() => undefined);
  for (const s of speaking) if (s.audioBlobKey) await ctx.blobs.delete(s.audioBlobKey).catch(() => undefined);
  const avatarKey = profile[0]?.googleAvatarBlobKey;
  if (avatarKey) await ctx.blobs.delete(avatarKey).catch(() => undefined);
  for (const table of DATA_TABLES) {
    await db.delete(table).where(eq(table.profileId, profileId));
  }
  const ownShares = await db.select().from(schema.shares).where(eq(schema.shares.ownerProfileId, profileId));
  for (const s of ownShares) {
    await db.delete(schema.groupItems).where(eq(schema.groupItems.shareId, s.id));
  }
  await db.delete(schema.shares).where(eq(schema.shares.ownerProfileId, profileId));
  await db.delete(schema.groupComments).where(eq(schema.groupComments.profileId, profileId));
  await db.delete(schema.groupItems).where(eq(schema.groupItems.createdByProfileId, profileId));
  await db.delete(schema.groupMembers).where(eq(schema.groupMembers.profileId, profileId));
  await db.delete(schema.googleSessions).where(eq(schema.googleSessions.profileId, profileId));
  await db.delete(schema.authSessions).where(eq(schema.authSessions.profileId, profileId));
  await db.delete(schema.settings).where(eq(schema.settings.key, `examGoal:${profileId}`));
  await db.delete(schema.settings).where(eq(schema.settings.key, `writingCardMaterialId:${profileId}`));
  await db.delete(schema.profiles).where(eq(schema.profiles.id, profileId));
}

async function profileStats(ctx: Ctx, profileId: number) {
  const db = ctx.db<typeof schema>();
  const [mats, cards, attempts, speaking, writing] = await Promise.all([
    db.select().from(schema.materials).where(eq(schema.materials.profileId, profileId)),
    db.select().from(schema.flashcards).where(eq(schema.flashcards.profileId, profileId)),
    db.select().from(schema.attempts).where(eq(schema.attempts.profileId, profileId)),
    db.select().from(schema.speakingAttempts).where(eq(schema.speakingAttempts.profileId, profileId)),
    db.select().from(schema.writingAttempts).where(eq(schema.writingAttempts.profileId, profileId)),
  ]);
  const correct = attempts.filter((a) => a.correct).length;
  return {
    materialCount: mats.length, cardCount: cards.length,
    masteredCards: cards.filter((c) => c.mastery >= 3).length,
    attemptCount: attempts.length,
    accuracy: attempts.length ? Math.round((correct / attempts.length) * 100) : null,
    speakingCount: speaking.length, writingCount: writing.length,
    lastWritingScore: writing[writing.length - 1]?.scoreLabel ?? "",
  };
}

type ShareInclude = {
  guide?: boolean; cards?: boolean; answers?: boolean; transcript?: boolean;
  essay?: boolean; feedback?: boolean; mistakes?: boolean; progress?: boolean; audio?: boolean;
};
const includeOf = (s: ShareRow): ShareInclude => parseJson<ShareInclude>(s.includeJson, {});

const SHARE_KIND_LABEL: Record<string, string> = {
  material: "学习资料", guide: "复习指南", cards: "记忆卡片组", set: "练习/模拟考试",
  listening: "听力练习", writing: "写作题目/批改", progress: "学习进度报告",
};

async function shareTargetTitle(ctx: Ctx, profileId: number, kind: string, refId: number): Promise<string> {
  const db = ctx.db<typeof schema>();
  if (kind === "progress") return "学习进度报告";
  if (kind === "material" || kind === "guide" || kind === "cards") {
    const [m] = await db.select().from(schema.materials).where(eq(schema.materials.id, refId));
    if (!m || m.profileId !== profileId) throw new Error("找不到要分享的资料，或它不属于当前档案。");
    if (kind === "guide") {
      const [g] = await db.select().from(schema.guides).where(eq(schema.guides.materialId, refId));
      if (!g) throw new Error("这份资料还没有复习指南，请先生成指南再分享。");
    }
    if (kind === "cards") {
      const cards = await db.select().from(schema.flashcards).where(eq(schema.flashcards.materialId, refId));
      if (!cards.length) throw new Error("这份资料还没有记忆卡片，请先生成卡片再分享。");
    }
    return m.title;
  }
  if (kind === "set") {
    const [s] = await db.select().from(schema.questionSets).where(eq(schema.questionSets.id, refId));
    if (!s || s.profileId !== profileId) throw new Error("找不到要分享的题集，或它不属于当前档案。");
    return s.title;
  }
  if (kind === "listening") {
    const [l] = await db.select().from(schema.listeningMaterials).where(eq(schema.listeningMaterials.id, refId));
    if (!l || l.profileId !== profileId) throw new Error("找不到要分享的听力练习，或它不属于当前档案。");
    return l.title;
  }
  if (kind === "writing") {
    const [w] = await db.select().from(schema.writingAttempts).where(eq(schema.writingAttempts.id, refId));
    if (!w || w.profileId !== profileId) throw new Error("找不到要分享的写作批改，或它不属于当前档案。");
    return `${w.templateLabel} · ${w.scoreLabel}`;
  }
  throw new Error("不支持的分享类型。");
}

/** Sanitized share payload for preview. Answers/essay/transcript/progress only when explicitly included. */
async function buildSharePreview(ctx: Ctx, share: ShareRow) {
  const db = ctx.db<typeof schema>();
  const inc = includeOf(share);
  const [owner] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, share.ownerProfileId));
  const base = {
    shareId: share.id, kind: share.kind, kindLabel: SHARE_KIND_LABEL[share.kind] ?? share.kind,
    title: share.title, permission: share.permission,
    ownerName: owner?.name ?? "一位学习者",
    expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
    include: {
      guide: !!inc.guide, cards: !!inc.cards, answers: !!inc.answers, transcript: !!inc.transcript,
      essay: !!inc.essay, feedback: !!inc.feedback, mistakes: !!inc.mistakes,
      progress: !!inc.progress, audio: !!inc.audio,
    },
    lines: [] as string[],
    canImport: share.permission !== "view" && share.kind !== "progress",
  };
  const lines: string[] = [];
  if (share.kind === "material" || share.kind === "guide" || share.kind === "cards") {
    const [m] = await db.select().from(schema.materials).where(eq(schema.materials.id, share.refId));
    if (!m) throw new Error("分享的内容已被作者删除。");
    lines.push(`类别：${CATEGORY_LABEL[m.category] ?? m.category}${m.subcategory ? ` · ${m.subcategory}` : ""}｜科目：${m.subject}`);
    if (share.kind === "material") lines.push("", clip(m.sourceText, 4000));
    if (share.kind === "guide" || inc.guide) {
      const [g] = await db.select().from(schema.guides)
        .where(eq(schema.guides.materialId, m.id)).orderBy(desc(schema.guides.id));
      if (g) {
        lines.push("", `【复习指南】${g.summary}`);
        for (const sec of parseJson<{ heading: string; points: string[] }[]>(g.sectionsJson, [])) {
          lines.push(`\n## ${sec.heading}`, ...sec.points.map((p) => `- ${p}`));
        }
        const terms = parseJson<{ term: string; definition: string }[]>(g.keyTermsJson, []);
        if (terms.length) lines.push("", "【关键术语】", ...terms.map((t) => `- ${t.term}：${t.definition}`));
      }
    }
    if (share.kind === "cards" || inc.cards) {
      const cards = await db.select().from(schema.flashcards).where(eq(schema.flashcards.materialId, m.id));
      lines.push("", `【记忆卡片 ${cards.length} 张】`, ...cards.slice(0, 60).map((c) => `- ${c.front} → ${c.back}`));
      if (cards.length > 60) lines.push(`…其余 ${cards.length - 60} 张导入后可见`);
    }
  } else if (share.kind === "set") {
    const [s] = await db.select().from(schema.questionSets).where(eq(schema.questionSets.id, share.refId));
    if (!s) throw new Error("分享的内容已被作者删除。");
    const qs = await db.select().from(schema.questions)
      .where(eq(schema.questions.setId, s.id)).orderBy(asc(schema.questions.id));
    lines.push(`${KIND_LABEL_SERVER[s.kind] ?? s.kind}｜${qs.length} 题${s.timeLimitSec ? `｜限时 ${Math.round(s.timeLimitSec / 60)} 分钟` : ""}`);
    lines.push(inc.answers ? "作者已包含答案与讲解（预览中显示）。" : "不含答案：导入练习并交卷后才会显示答案与讲解。");
    qs.forEach((q, i) => {
      lines.push("", `${i + 1}. [${q.topic}·${q.difficulty}] ${q.stem}`);
      parseJson<string[]>(q.optionsJson, []).forEach((o, j) => lines.push(`   ${"ABCD"[j] ?? j}. ${o}`));
      if (inc.answers) lines.push(`   答案：${correctAnswerText(q)}`, `   讲解：${q.explanation}`);
    });
  } else if (share.kind === "listening") {
    const [l] = await db.select().from(schema.listeningMaterials).where(eq(schema.listeningMaterials.id, share.refId));
    if (!l) throw new Error("分享的内容已被作者删除。");
    const qs = l.setId
      ? await db.select().from(schema.questions).where(eq(schema.questions.setId, l.setId)).orderBy(asc(schema.questions.id))
      : [];
    lines.push(`${CATEGORY_LABEL[l.category] ?? l.category}｜${l.scenario}｜难度 ${l.difficulty}｜${qs.length} 题`);
    lines.push(l.audioBlobKey
      ? (inc.audio ? "包含作者上传的音频文件。" : "作者未包含音频文件，导入后用语音朗读听力稿。")
      : "导入后用浏览器语音分角色朗读。");
    if (inc.transcript) {
      lines.push("", "【听力稿】");
      for (const line of parseJson<{ speaker: string; text: string }[]>(l.linesJson, [])) {
        lines.push(`${line.speaker}: ${line.text}`);
      }
    } else {
      lines.push("听力稿未包含在预览中，导入练习并交卷后可见。");
    }
    qs.forEach((q, i) => {
      lines.push("", `${i + 1}. ${q.stem}`);
      parseJson<string[]>(q.optionsJson, []).forEach((o, j) => lines.push(`   ${"ABCD"[j] ?? j}. ${o}`));
    });
  } else if (share.kind === "writing") {
    const [w] = await db.select().from(schema.writingAttempts).where(eq(schema.writingAttempts.id, share.refId));
    if (!w) throw new Error("分享的内容已被作者删除。");
    lines.push(`【题目】${w.prompt}`);
    if (inc.essay) lines.push("", "【作文原文】", w.essay);
    else lines.push("", "（作者未分享作文原文）");
    if (inc.feedback) {
      const fb = parseJson<WritingFeedback>(w.feedbackJson, EMPTY_WRITING_FEEDBACK);
      lines.push("", `【批改摘要】预估 ${w.scoreLabel}（${fb.scoreRange || "区间未记录"}）`, fb.summary);
      for (const d of fb.dimensions ?? []) lines.push(`- ${d.name}：${d.scoreLabel} — ${d.comment}`);
      for (const issue of fb.topIssues ?? []) lines.push(`- 优先改进：${issue.title} — ${issue.detail}`);
    } else {
      lines.push("", "（作者未分享批改结果，仅分享题目）");
    }
  } else if (share.kind === "progress") {
    if (!inc.progress) throw new Error("这份进度分享未包含进度数据。");
    const stats = await profileStats(ctx, share.ownerProfileId);
    lines.push(
      `资料 ${stats.materialCount} 份｜记忆卡片 ${stats.cardCount} 张（已掌握 ${stats.masteredCards}）`,
      `答题 ${stats.attemptCount} 道｜正确率 ${stats.accuracy === null ? "暂无" : `${stats.accuracy}%`}`,
      `口语练习 ${stats.speakingCount} 次｜写作批改 ${stats.writingCount} 篇${stats.lastWritingScore ? `（最近 ${stats.lastWritingScore}）` : ""}`,
    );
    if (inc.mistakes) {
      const weak = (await weakTopics(ctx, share.ownerProfileId)).filter((t) => t.wrong > 0).slice(0, 5);
      if (weak.length) lines.push("", "【薄弱知识点】", ...weak.map((t) => `- ${t.subject}·${t.topic}：答错 ${t.wrong}/${t.total}`));
    }
  }
  return { ...base, lines };
}

const KIND_LABEL_SERVER: Record<string, string> = {
  practice: "专项练习", exam: "模拟考试", mistake_retry: "错题同类题", weak_focus: "薄弱强化", listening: "听力练习",
};

const sharePreviewSchema = z.object({
  shareId: z.number(), kind: z.string(), kindLabel: z.string(), title: z.string(),
  permission: z.string(), ownerName: z.string(), expiresAt: z.string().nullable(),
  include: z.object({
    guide: z.boolean(), cards: z.boolean(), answers: z.boolean(), transcript: z.boolean(),
    essay: z.boolean(), feedback: z.boolean(), mistakes: z.boolean(), progress: z.boolean(), audio: z.boolean(),
  }),
  lines: z.array(z.string()), canImport: z.boolean(),
});

async function loadShareByCode(ctx: Ctx, code: string): Promise<ShareRow> {
  const db = ctx.db<typeof schema>();
  const hash = await codeHash(code);
  const [share] = await db.select().from(schema.shares).where(eq(schema.shares.codeHash, hash));
  if (!share) throw new Error("分享码无效，请检查后重试。");
  if (share.revokedAt) throw new Error("这份分享已被作者撤销，分享码已失效。");
  if (share.expiresAt && share.expiresAt.getTime() <= Date.now()) {
    throw new Error("这份分享已过期，分享码已失效。");
  }
  return share;
}

/** Copy shared content into the recipient profile. Returns a human summary. */
async function importShareContent(ctx: Ctx, share: ShareRow, target: ProfileRow): Promise<{ kind: string; newId: number; message: string }> {
  const db = ctx.db<typeof schema>();
  const inc = includeOf(share);
  const pid = target.id;
  if (share.kind === "material" || share.kind === "guide" || share.kind === "cards") {
    const [m] = await db.select().from(schema.materials).where(eq(schema.materials.id, share.refId));
    if (!m) throw new Error("分享的内容已被作者删除。");
    const [g] = await db.select().from(schema.guides)
      .where(eq(schema.guides.materialId, m.id)).orderBy(desc(schema.guides.id));
    const sourceText = share.kind === "material"
      ? m.sourceText
      : g
        ? [g.summary, ...parseJson<{ heading: string; points: string[] }[]>(g.sectionsJson, [])
            .map((s) => `${s.heading}\n${s.points.join("\n")}`)].join("\n\n")
        : m.sourceText;
    const [copy] = await db.insert(schema.materials).values({
      profileId: pid, title: `${m.title}（分享副本）`, category: m.category, subcategory: m.subcategory,
      subject: m.subject, level: m.level, sourceText,
    }).returning();
    if (!copy) throw new Error("导入失败，请重试。");
    if ((share.kind === "guide" || inc.guide) && g) {
      await db.insert(schema.guides).values({
        profileId: pid, materialId: copy.id, summary: g.summary,
        sectionsJson: g.sectionsJson, keyTermsJson: g.keyTermsJson,
      });
    }
    if (share.kind === "cards" || inc.cards) {
      const cards = await db.select().from(schema.flashcards).where(eq(schema.flashcards.materialId, m.id));
      if (cards.length) {
        await db.insert(schema.flashcards).values(cards.map((c) => ({
          profileId: pid, materialId: copy.id, front: c.front, back: c.back, topic: c.topic, dueAt: new Date(),
        })));
      }
    }
    return { kind: "material", newId: copy.id, message: `已把《${m.title}》复制到你的档案，原作者数据不受影响。` };
  }
  if (share.kind === "set") {
    const [s] = await db.select().from(schema.questionSets).where(eq(schema.questionSets.id, share.refId));
    if (!s) throw new Error("分享的内容已被作者删除。");
    const qs = await db.select().from(schema.questions)
      .where(eq(schema.questions.setId, s.id)).orderBy(asc(schema.questions.id));
    const [copy] = await db.insert(schema.questionSets).values({
      profileId: pid, materialId: null, kind: s.kind === "listening" ? "practice" : s.kind,
      category: s.category, title: `${s.title}（分享副本）`, subject: s.subject, timeLimitSec: s.timeLimitSec,
    }).returning();
    if (!copy) throw new Error("导入失败，请重试。");
    if (qs.length) {
      await db.insert(schema.questions).values(qs.map((q) => ({
        profileId: pid, setId: copy.id, stem: q.stem, optionsJson: q.optionsJson,
        answerIndex: q.answerIndex, qtype: q.qtype, answerText: q.answerText,
        acceptableJson: q.acceptableJson, explanation: q.explanation,
        mistakeAnalysis: q.mistakeAnalysis, topic: q.topic, difficulty: q.difficulty,
      })));
    }
    return { kind: "set", newId: copy.id, message: `已把题集《${s.title}》复制到你的档案，交卷后才会显示答案。` };
  }
  if (share.kind === "listening") {
    const [l] = await db.select().from(schema.listeningMaterials).where(eq(schema.listeningMaterials.id, share.refId));
    if (!l) throw new Error("分享的内容已被作者删除。");
    let newSetId: number | null = null;
    if (l.setId) {
      const qs = await db.select().from(schema.questions)
        .where(eq(schema.questions.setId, l.setId)).orderBy(asc(schema.questions.id));
      const [copySet] = await db.insert(schema.questionSets).values({
        profileId: pid, materialId: null, kind: "listening", category: l.category,
        title: `听力 · ${l.title}（分享副本）`, subject: l.subcategory || "听力",
      }).returning();
      if (copySet) {
        newSetId = copySet.id;
        if (qs.length) {
          await db.insert(schema.questions).values(qs.map((q) => ({
            profileId: pid, setId: copySet.id, stem: q.stem, optionsJson: q.optionsJson,
            answerIndex: q.answerIndex, qtype: q.qtype, answerText: q.answerText,
            acceptableJson: q.acceptableJson, explanation: q.explanation,
            mistakeAnalysis: q.mistakeAnalysis, topic: q.topic, difficulty: q.difficulty,
          })));
        }
      }
    }
    const [copy] = await db.insert(schema.listeningMaterials).values({
      profileId: pid, materialId: null, setId: newSetId, category: l.category, subcategory: l.subcategory,
      title: `${l.title}（分享副本）`, scenario: l.scenario, difficulty: l.difficulty, language: l.language,
      source: l.source, linesJson: l.linesJson, keyPhrasesJson: l.keyPhrasesJson,
      audioMime: inc.audio ? l.audioMime : null, audioName: inc.audio ? l.audioName : null,
    }).returning();
    if (!copy) throw new Error("导入失败，请重试。");
    if (inc.audio && l.audioBlobKey) {
      try {
        const url = await ctx.blobs.getUrl(l.audioBlobKey);
        const res = await fetch(url);
        if (res.ok) {
          const bytes = new Uint8Array(await res.arrayBuffer());
          const key = `listening/${copy.id}/shared-${(l.audioName ?? "audio").replace(/[^\w.\-]+/g, "_")}`;
          if (await ctx.blobs.put(key, bytes, { contentType: l.audioMime ?? "audio/mpeg" })) {
            await db.update(schema.listeningMaterials).set({ audioBlobKey: key })
              .where(eq(schema.listeningMaterials.id, copy.id));
          }
        }
      } catch { /* audio copy is best-effort; transcript practice still works */ }
    }
    return { kind: "listening", newId: copy.id, message: `已把听力《${l.title}》复制到你的档案。` };
  }
  if (share.kind === "writing") {
    const [w] = await db.select().from(schema.writingAttempts).where(eq(schema.writingAttempts.id, share.refId));
    if (!w) throw new Error("分享的内容已被作者删除。");
    const [draft] = await db.insert(schema.writingDrafts).values({
      profileId: pid, materialId: null, category: w.category, template: w.template,
      prompt: w.prompt, essay: inc.essay ? w.essay : "", outline: "",
      mode: "practice", targetScore: w.targetScore,
    }).returning();
    if (!draft) throw new Error("导入失败，请重试。");
    if (inc.feedback) {
      await db.insert(schema.writingAttempts).values({
        profileId: pid, materialId: null, category: w.category, template: w.template,
        templateLabel: `${w.templateLabel}（分享副本）`, prompt: w.prompt,
        essay: inc.essay ? w.essay : "（作者未分享作文原文）", outline: "",
        mode: "practice", targetScore: w.targetScore, wordCount: inc.essay ? w.wordCount : 0,
        scoreLabel: w.scoreLabel, scoreValue: w.scoreValue, scoreRatio: w.scoreRatio,
        errorCount: w.errorCount, feedbackJson: w.feedbackJson,
      });
    }
    return { kind: "writing", newId: draft.id, message: "已把写作题目复制到你的写作草稿，可直接开始作答。" };
  }
  throw new Error("进度报告只能查看，不能导入。");
}

/* ---- Google Sign-In (OpenID Connect, ID-token flow) ----
   The Space runtime exposes no stable OAuth redirect origin, no server
   secret store and no session cookie, so Google login is configurable:
   once the owner creates a Google OAuth Web client and saves its (public)
   Client ID here, the browser obtains an ID token via Google Identity
   Services and this server verifies signature/issuer/audience/expiry/nonce
   before creating a session. No Google password is ever collected. */

async function googleClientId(ctx: Ctx): Promise<string | null> {
  return ctx.env.GOOGLE_CLIENT_ID?.trim() || getSetting(ctx, "googleClientId");
}

function base64UrlDecode(segment: string): Uint8Array<ArrayBuffer> {
  const b64 = segment.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(segment.length / 4) * 4, "=");
  return Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
}

type GoogleClaims = {
  sub: string; email?: string; email_verified?: boolean; name?: string; picture?: string;
  iss: string; aud: string; exp: number; nonce?: string;
};

async function verifyGoogleIdToken(credential: string, clientId: string): Promise<GoogleClaims> {
  const parts = credential.split(".");
  if (parts.length !== 3) throw new Error("Google 登录凭证格式不正确。");
  const [headerSeg, payloadSeg, signatureSeg] = parts as [string, string, string];
  const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(headerSeg))) as { kid?: string; alg?: string };
  if (header.alg !== "RS256" || !header.kid) throw new Error("Google 登录凭证签名算法不受支持。");
  const jwksRes = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!jwksRes.ok) throw new Error("暂时无法获取 Google 公钥验证登录，请稍后再试。");
  type Jwk = {
    kid?: string; kty?: string; n?: string; e?: string; alg?: string; use?: string;
    crv?: string; d?: string; dp?: string; dq?: string; ext?: boolean; k?: string;
    key_ops?: string[]; oth?: { d?: string; r?: string; t?: string }[];
    p?: string; q?: string; qi?: string; x?: string; y?: string;
  };
  const jwks = (await jwksRes.json()) as { keys: Jwk[] };
  const jwk = jwks.keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("Google 登录凭证的签名密钥无法验证。");
  const key = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5", key, base64UrlDecode(signatureSeg),
    new TextEncoder().encode(`${headerSeg}.${payloadSeg}`),
  );
  if (!valid) throw new Error("Google 登录凭证签名验证失败。");
  const claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadSeg))) as GoogleClaims;
  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") {
    throw new Error("Google 登录凭证签发者不正确。");
  }
  if (claims.aud !== clientId) throw new Error("Google 登录凭证不是发给本应用的。");
  if (!claims.exp || claims.exp * 1000 <= Date.now()) throw new Error("Google 登录凭证已过期，请重新登录。");
  if (!claims.sub) throw new Error("Google 登录凭证缺少账号标识。");
  return claims;
}


/* ---------------- User feedback ---------------- */

const feedbackOutSchema = z.object({
  id: z.number(), profileId: z.number().nullable(), email: z.string().nullable(),
  type: z.string(), content: z.string(), page: z.string(), status: z.string(),
  createdAt: z.string(),
});

async function requireAdmin(ctx: Ctx): Promise<ProfileRow> {
  const profile = await activeProfile(ctx);
  if (!profile || !isAdminProfile(ctx, profile)) {
    throw new Error("只有管理员可以查看。");
  }
  return profile;
}

/* ---- Unified start-review: one form + chatbox ----
 * Rule-parse the natural-language request first (question count, wants
 * guide/cards/questions, exam hints, material reference), then ONE AI call
 * both interprets the remaining intent (topic/subject) and generates the
 * content — Groq free tier is 100 req/day, so no separate parse call. */
function parseChatIntent(prompt: string) {
  const p = prompt.trim();
  const countMatch = p.match(/(\d{1,2})\s*(?:道|题|questions?|problems?)/i)
    ?? p.match(/(?:出|来|做|give me|make)\s*(\d{1,2})\b/i);
  const chatCount = countMatch ? Math.max(0, Math.min(30, Number(countMatch[1]))) : null;
  const wantsQuestions = /题|练习|模拟考|测验|quiz|questions?|practice|mock exam/i.test(p);
  const wantsCards = /卡片|记忆卡|flashcards?/i.test(p);
  const wantsGuide = /指南|总结|整理|要点|study guide|summary|notes/i.test(p);
  const refersMaterial = /上传|我的笔记|这份资料|这份笔记|根据资料|根据笔记|uploaded|my notes|this material/i.test(p);
  const offTopic = /批改.*作文|作文批改|听力练习|口语练习|练听力|练口语|writing feedback|listening practice|speaking practice/i.test(p);
  const hints: [RegExp, string, string][] = [
    [/ap\s*bio|ap biology/i, "ap", "AP Biology"],
    [/ap\s*calc|ap calculus/i, "ap", "AP Calculus AB"],
    [/ap\s*chem|ap chemistry/i, "ap", "AP Chemistry"],
    [/ap\s*physics/i, "ap", "AP Physics 1"],
    [/apush|ap us history/i, "ap", "AP US History (APUSH)"],
    [/ap\s*psych/i, "ap", "AP Psychology"],
    [/ap\s*stat/i, "ap", "AP Statistics"],
    [/\bap\b/i, "ap", ""],
    [/toefl|托福/i, "toefl", ""],
    [/ielts|雅思/i, "ielts", ""],
    [/cet[-\s]?6|六级/i, "cet6", ""],
    [/cet[-\s]?4|四级/i, "cet4", ""],
    [/\bsat\b/i, "sat", ""],
    [/\bact\b/i, "act", ""],
    [/高考/, "gaokao", ""],
    [/中考/, "zhongkao", ""],
    [/考研/, "kaoyan", ""],
    [/a[-\s]?level|gcse/i, "alevel", ""],
    [/\bib\b/i, "ib", ""],
  ];
  const hint = hints.find(([re]) => re.test(p));
  const stripped = p
    .replace(/帮我|请|我想|我要|想要|复习|学习|一下|生成|做|出题|卡片|指南|练习|总结|please|help me|review|study|make|generate/gi, "")
    .replace(/[\s，。、；：！？·,.!?;:'"“”‘’()（）《》/\\|_-]+/g, "");
  return {
    chatCount, wantsQuestions, wantsCards, wantsGuide, refersMaterial, offTopic,
    hintCategory: hint?.[1] ?? null, hintSubcategory: hint?.[2] ?? "",
    vague: p.length > 0 && stripped.length < 2,
    mockExam: /模拟考|mock exam/i.test(p),
  };
}

const startQuestionSchema = z.object({
  qtype: z.enum(["choice", "truefalse", "fill", "short"]),
  stem: z.string(), options: z.array(z.string()).max(4),
  answerIndex: z.number().int().min(-1).max(3), answerText: z.string(),
  acceptableAnswers: z.array(z.string()).max(6),
  explanation: z.string(), mistakeAnalysis: z.string(),
  topic: z.string(), difficulty: z.enum(["基础", "中等", "挑战"]),
});

export const Actions = {
getDashboard: defineAction({
description: "Returns materials, study stats, today's due flashcards, exam goal, weak topics, accuracy trend and recent sets.",
request: z.object({}),
response: z.object({
materials: z.array(materialOut),
stats: z.object({
materialCount: z.number(), cardCount: z.number(), masteredCards: z.number(), dueCardCount: z.number(),
attemptCount: z.number(), correctCount: z.number(), accuracy: z.number().nullable(),
mistakeCount: z.number(), studyMinutes: z.number(), setCount: z.number(),
}),
examGoal: z.object({ title: z.string(), date: z.string(), subject: z.string()}).nullable(),
dueByMaterial: z.array(z.object({ materialId: z.number(), title: z.string(), subject: z.string(), dueCount: z.number()})),
masteryDist: z.array(z.number()),
dailyTrend: z.array(z.object({ date: z.string(), total: z.number(), correct: z.number(), accuracy: z.number().nullable()})),
      weakTopics: z.array(z.object({ topic: z.string(), subject: z.string(), category: z.string(), materialId: z.number().nullable(), total: z.number(), wrong: z.number(), accuracy: z.number() })),
      subjectStats: z.array(z.object({ subject: z.string(), category: z.string(), total: z.number(), correct: z.number(), accuracy: z.number() })),
      categoryStats: z.array(z.object({
        category: z.string(), materialCount: z.number(), dueCardCount: z.number(),
        attemptCount: z.number(), correctCount: z.number(), accuracy: z.number().nullable(), mistakeCount: z.number(),
      })),
recentSets: z.array(z.object({
        id: z.number(), materialId: z.number().nullable(), kind: z.string(), category: z.string(), title: z.string(), subject: z.string(),
questionCount: z.number(), answeredCount: z.number(), correctCount: z.number(), createdAt: z.string(),
})),
activityAt: z.array(z.string()),
audioStats: z.object({
listeningCount: z.number(), listeningAttemptCount: z.number(), listeningAccuracy: z.number().nullable(),
speakingCount: z.number(), lastSpeakingAt: z.string().nullable(), lastSpeakingScore: z.string(),
recentSpeaking: z.array(z.object({ id: z.number(), category: z.string(), template: z.string(), scoreLabel: z.string(), wpm: z.number(), createdAt: z.string() })),
}),
writingStats: z.object({
count: z.number(), draftCount: z.number(), lastScoreLabel: z.string(), lastAt: z.string().nullable(),
recent: z.array(z.object({ id: z.number(), category: z.string(), templateLabel: z.string(), scoreLabel: z.string(), scoreRatio: z.number().nullable(), wordCount: z.number(), errorCount: z.number(), createdAt: z.string() })),
topErrors: z.array(z.object({ tag: z.string(), count: z.number() })),
weakDimensions: z.array(z.object({ name: z.string(), avgRatio: z.number(), samples: z.number() })),
}),
}),
async handler(ctx) {
const db = ctx.db<typeof schema>();
const now = Date.now();
const profile = await activeProfile(ctx);
const pid = profile?.id ?? -1; // guest mode: no saved data
const [mats, guides, cards, sets, questions, attempts, sessions, weak, goalRaw, listeningRows, speakingRows, writingRows, writingDraftRows] = await Promise.all([
db.select().from(schema.materials).where(eq(schema.materials.profileId, pid)).orderBy(desc(schema.materials.id)),
db.select().from(schema.guides).where(eq(schema.guides.profileId, pid)),
db.select().from(schema.flashcards).where(eq(schema.flashcards.profileId, pid)),
db.select().from(schema.questionSets).where(eq(schema.questionSets.profileId, pid)).orderBy(desc(schema.questionSets.id)),
db.select().from(schema.questions).where(eq(schema.questions.profileId, pid)),
db.select().from(schema.attempts).where(eq(schema.attempts.profileId, pid)).orderBy(desc(schema.attempts.id)),
db.select().from(schema.studySessions).where(eq(schema.studySessions.profileId, pid)),
weakTopics(ctx, pid),
profile ? getSetting(ctx, `examGoal:${pid}`).then(async (v) => v ?? (pid === 1 ? getSetting(ctx, "examGoal") : null)) : Promise.resolve(null),
db.select().from(schema.listeningMaterials).where(eq(schema.listeningMaterials.profileId, pid)),
db.select().from(schema.speakingAttempts).where(eq(schema.speakingAttempts.profileId, pid)).orderBy(desc(schema.speakingAttempts.id)),
db.select().from(schema.writingAttempts).where(eq(schema.writingAttempts.profileId, pid)).orderBy(desc(schema.writingAttempts.id)),
db.select().from(schema.writingDrafts).where(eq(schema.writingDrafts.profileId, pid)),
]);
const dueCards = cards.filter((c) => isDue(c.dueAt, now));
const materials = await Promise.all(mats.map((m) => materialToOut(ctx, m, {
g: guides.filter((g) => g.materialId === m.id).length,
c: cards.filter((c) => c.materialId === m.id).length,
s: sets.filter((s) => s.materialId === m.id).length,
due: dueCards.filter((c) => c.materialId === m.id).length,
})));
const masteredQ = new Set(questions.filter((q) => q.mistakeMasteredAt).map((q) => q.id));
const latestByQ = new Map<number, number>();
for (const a of attempts) if (!latestByQ.has(a.questionId)) latestByQ.set(a.questionId, a.correct);
const mistakeCount = [...latestByQ.entries()].filter(([qid, c]) =>!c &&!masteredQ.has(qid)).length;
const correctCount = attempts.filter((a) => a.correct).length;
const studySec = attempts.reduce((n, a) => n + a.durationSec, 0)
+ writingRows.reduce((n, w) => n + w.durationSec, 0)
+ sessions.reduce((n, s) => n + Math.max(0, (s.endedAt.getTime() - s.startedAt.getTime()) / 1000), 0);
      const subjMap = new Map<string, { subject: string; category: string; total: number; correct: number }>();
      const setById = new Map(sets.map((s) => [s.id, s]));
      for (const a of attempts) {
        const set = setById.get(a.setId);
        const subject = set?.subject ?? "其他";
        const category = set?.category ?? "school";
        const key = `${category}::${subject}`;
        const cur = subjMap.get(key) ?? { subject, category, total: 0, correct: 0 };
        cur.total += 1; if (a.correct) cur.correct += 1; subjMap.set(key, cur);
      }
      const catMap = new Map<string, { category: string; materialCount: number; dueCardCount: number; attemptCount: number; correctCount: number; mistakeCount: number }>();
      const catOf = (c: string) => {
        const cur = catMap.get(c) ?? { category: c, materialCount: 0, dueCardCount: 0, attemptCount: 0, correctCount: 0, mistakeCount: 0 };
        catMap.set(c, cur); return cur;
      };
      for (const m of mats) catOf(m.category).materialCount += 1;
      const cardMaterial = new Map(mats.map((m) => [m.id, m.category]));
      for (const c of dueCards) catOf(cardMaterial.get(c.materialId) ?? "school").dueCardCount += 1;
      for (const a of attempts) {
        const cur = catOf(setById.get(a.setId)?.category ?? "school");
        cur.attemptCount += 1; if (a.correct) cur.correctCount += 1;
      }
      const questionSetOf = new Map(questions.map((q) => [q.id, q.setId]));
      for (const [qid, c] of latestByQ.entries()) {
        if (!c && !masteredQ.has(qid)) catOf(setById.get(questionSetOf.get(qid) ?? -1)?.category ?? "school").mistakeCount += 1;
      }
      const categoryStats = [...catMap.values()]
        .map((c) => ({ ...c, accuracy: c.attemptCount ? Math.round((c.correctCount / c.attemptCount) * 100) : null }))
        .sort((a, b) => b.materialCount - a.materialCount);
const recentSets = sets.slice(0, 12).map((s) => {
const qs = questions.filter((q) => q.setId === s.id);
const lastByQ = new Map<number, number>();
for (const a of attempts.filter((x) => x.setId === s.id)) if (!lastByQ.has(a.questionId)) lastByQ.set(a.questionId, a.correct);
return {
          id: s.id, materialId: s.materialId, kind: s.kind, category: s.category, title: s.title, subject: s.subject,
questionCount: qs.length, answeredCount: lastByQ.size,
correctCount: [...lastByQ.values()].filter(Boolean).length,
createdAt: s.createdAt.toISOString(),
};
});
const masteryDist = [0, 0, 0, 0];
for (const c of cards) {
const k = Math.max(0, Math.min(3, c.mastery));
masteryDist[k] = (masteryDist[k]?? 0) + 1;
}
const trendMap = new Map<string, { total: number; correct: number}>();
for (const a of attempts) {
const d = a.answeredAt;
const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const cur = trendMap.get(key)?? { total: 0, correct: 0};
cur.total += 1; if (a.correct) cur.correct += 1; trendMap.set(key, cur);
}
const dailyTrend: { date: string; total: number; correct: number; accuracy: number | null}[] = [];
for (let i = 13; i >= 0; i--) {
const d = new Date(); d.setDate(d.getDate() - i);
const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const cur = trendMap.get(key);
dailyTrend.push({ date: key, total: cur?.total?? 0, correct: cur?.correct?? 0, accuracy: cur?.total? Math.round((cur.correct / cur.total) * 100): null});
}
const dueByMaterial = mats
.map((m) => ({ materialId: m.id, title: m.title, subject: m.subject, dueCount: dueCards.filter((c) => c.materialId === m.id).length}))
.filter((d) => d.dueCount > 0)
.sort((a, b) => b.dueCount - a.dueCount);
const examGoal = goalRaw? parseJson<{ title: string; date: string; subject: string} | null>(goalRaw, null): null;
return {
materials,
stats: {
materialCount: mats.length, cardCount: cards.length,
masteredCards: cards.filter((c) => c.mastery >= 3).length,
dueCardCount: dueCards.length,
attemptCount: attempts.length, correctCount,
accuracy: attempts.length? Math.round((correctCount / attempts.length) * 100): null,
mistakeCount, studyMinutes: Math.round(studySec / 60), setCount: sets.length,
},
examGoal: examGoal && examGoal.date? examGoal: null,
dueByMaterial,
masteryDist,
dailyTrend,
weakTopics: weak.filter((t) => t.wrong > 0).slice(0, 10),
        categoryStats,
        subjectStats: [...subjMap.values()]
.map((s) => ({...s, accuracy: s.total? Math.round((s.correct / s.total) * 100): 0}))
.sort((a, b) => a.accuracy - b.accuracy),
recentSets,
activityAt: [...attempts.slice(0, 400).map((a) => a.answeredAt.toISOString()), ...writingRows.map((w) => w.createdAt.toISOString()), ...sessions.map((s) => s.endedAt.toISOString())],
audioStats: (() => {
const listeningSetIds = new Set(sets.filter((s) => s.kind === "listening").map((s) => s.id));
const la = attempts.filter((a) => listeningSetIds.has(a.setId));
const lastSp = speakingRows[0];
return {
listeningCount: listeningRows.length,
listeningAttemptCount: la.length,
listeningAccuracy: la.length ? Math.round((la.filter((a) => a.correct).length / la.length) * 100) : null,
speakingCount: speakingRows.length,
lastSpeakingAt: lastSp ? lastSp.createdAt.toISOString() : null,
lastSpeakingScore: lastSp?.scoreLabel ?? "",
recentSpeaking: speakingRows.slice(0, 6).map((r) => ({ id: r.id, category: r.category, template: r.template, scoreLabel: r.scoreLabel, wpm: r.wpm, createdAt: r.createdAt.toISOString() })),
};
})(),
writingStats: (() => {
const errMap = new Map<string, number>();
const dimMap = new Map<string, { sum: number; n: number }>();
for (const w of writingRows.slice(0, 30)) {
const fb = parseJson<WritingFeedback>(w.feedbackJson, EMPTY_WRITING_FEEDBACK);
for (const e of fb.errorTags ?? []) errMap.set(e.tag, (errMap.get(e.tag) ?? 0) + e.count);
for (const d of fb.dimensions ?? []) {
if (!d.maxValue) continue;
const cur = dimMap.get(d.name) ?? { sum: 0, n: 0 };
cur.sum += Math.max(0, Math.min(1, d.scoreValue / d.maxValue)); cur.n += 1;
dimMap.set(d.name, cur);
}
}
const lastW = writingRows[0];
return {
count: writingRows.length,
draftCount: writingDraftRows.length,
lastScoreLabel: lastW?.scoreLabel ?? "",
lastAt: lastW ? lastW.createdAt.toISOString() : null,
recent: writingRows.slice(0, 8).map((w) => ({
id: w.id, category: w.category, templateLabel: w.templateLabel, scoreLabel: w.scoreLabel,
scoreRatio: w.scoreRatio, wordCount: w.wordCount, errorCount: w.errorCount, createdAt: w.createdAt.toISOString(),
})),
topErrors: [...errMap.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count).slice(0, 6),
weakDimensions: [...dimMap.entries()].map(([name, v]) => ({ name, avgRatio: Math.round((v.sum / v.n) * 100), samples: v.n }))
.sort((a, b) => a.avgRatio - b.avgRatio).slice(0, 5),
};
})(),
};
},
}),

setExamGoal: defineAction({
description: "Saves the student's exam goal (name, date, subject) for the countdown and today's plan.",
request: z.object({
title: z.string().trim().min(1, "请填写考试名称").max(60),
date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "请选择考试日期"),
subject: z.string().trim().max(40).default(""),
}),
response: z.object({ ok: z.boolean()}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const value = JSON.stringify({ title: args.title, date: args.date, subject: args.subject});
await setSetting(ctx, `examGoal:${profile.id}`, value);
ctx.invalidateQueries();
return { ok: true};
},
}),

clearExamGoal: defineAction({
description: "Clears the saved exam goal.",
request: z.object({}),
response: z.object({ ok: z.boolean()}),
async handler(ctx) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
await db.delete(schema.settings).where(eq(schema.settings.key, `examGoal:${profile.id}`));
if (profile.id === 1) await db.delete(schema.settings).where(eq(schema.settings.key, "examGoal"));
ctx.invalidateQueries();
return { ok: true};
},
}),

createMaterial: defineAction({
description: "Saves uploaded or pasted study material (text, PDF or a photo of notes); photos are transcribed to text by AI vision.",
request: z.object({
      title: z.string().trim().min(1, "请填写资料标题").max(120),
      category: categoryEnum.default("school"),
      subcategory: z.string().trim().max(60).default(""),
      targetScore: z.string().trim().max(30).default(""),
      examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
      subject: z.string().trim().min(1, "请选择或填写科目").max(40),
      level: z.string().trim().max(40).default(""),
      sourceText: z.string().max(60000).default(""),
file: z.object({
dataBase64: z.string().max(36_000_000),
mimeType: z.string().max(100),
name: z.string().max(200),
}).nullable().default(null),
}),
response: z.object({ id: z.number(), transcribed: z.boolean()}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
let sourceText = args.sourceText.trim();
let transcribed = false;
const file = args.file;
if (sourceText.length < 20 && file && (file.mimeType === "image/jpeg" || file.mimeType === "image/png")) {
sourceText = (await aiComplete(ctx, 
"请把这张学习资料照片中的全部文字准确转录出来，包括公式、定义和例题。保持原有结构，用换行分段。只输出转录内容，不要添加解释。",
{ schema: z.string(), images: [{ dataBase64: file.dataBase64, mimeType: file.mimeType, filename: file.name}]},
)).trim();
transcribed = true;
}
if (file && file.mimeType === "application/pdf") {
try {
const bytes = Uint8Array.from(atob(file.dataBase64), (ch) => ch.charCodeAt(0));
const pdf = await getDocumentProxy(bytes);
const extracted = await extractText(pdf, { mergePages: true});
const pdfText = (Array.isArray(extracted.text) ? extracted.text.join("\n") : extracted.text).trim();
sourceText = [sourceText, pdfText].filter(Boolean).join("\n\n").slice(0, 60000);
} catch { /* length check below reports it */}
if (sourceText.length < 20) {
throw new Error("这份 PDF 没有可提取的文字（可能是扫描件）。请把页面拍照上传，或粘贴文字内容。");
}
}
if (sourceText.length < 20) {
throw new Error("没有读到足够的文字内容。请粘贴资料文字，或上传清晰的笔记照片 / 带文字层的 PDF。");
}
      const [row] = await db.insert(schema.materials).values({
        profileId: profile.id,
        title: args.title, category: args.category, subcategory: args.subcategory,
        targetScore: args.targetScore, examDate: args.examDate,
        subject: args.subject, level: args.level, sourceText,
fileMime: file?.mimeType?? null, fileName: file?.name?? null,
}).returning();
if (!row) throw new Error("保存资料失败，请重试。");
if (file) {
const bytes = Uint8Array.from(atob(file.dataBase64), (ch) => ch.charCodeAt(0));
const key = `materials/${row.id}/${file.name.replace(/[^\w.\-]+/g, "_")}`;
if (await ctx.blobs.put(key, bytes, { contentType: file.mimeType})) {
await db.update(schema.materials).set({ fileBlobKey: key}).where(eq(schema.materials.id, row.id));
}
}
ctx.invalidateQueries();
return { id: row.id, transcribed};
},
}),

updateMaterial: defineAction({
description: "Renames a study material and updates its subject and level.",
request: z.object({
      id: z.number().int(),
      title: z.string().trim().min(1, "请填写资料标题").max(120),
      category: categoryEnum.default("school"),
      subcategory: z.string().trim().max(60).default(""),
      targetScore: z.string().trim().max(30).default(""),
      examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
      subject: z.string().trim().min(1, "请选择或填写科目").max(40),
      level: z.string().trim().max(40).default(""),
}),
response: z.object({ ok: z.boolean()}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
await db.update(schema.materials)
        .set({ title: args.title, category: args.category, subcategory: args.subcategory, targetScore: args.targetScore, examDate: args.examDate, subject: args.subject, level: args.level })
.where(and(eq(schema.materials.id, args.id), eq(schema.materials.profileId, profile.id)));
ctx.invalidateQueries();
return { ok: true};
},
}),

deleteMaterial: defineAction({
description: "Deletes a study material together with its guide, flashcards and question sets.",
request: z.object({ id: z.number().int()}),
response: z.object({ ok: z.boolean()}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const [m] = await db.select().from(schema.materials).where(eq(schema.materials.id, args.id));
if (!m || m.profileId !== profile.id) throw new Error("找不到这份资料，或它不属于当前档案。");
const sets = await db.select().from(schema.questionSets).where(eq(schema.questionSets.materialId, args.id));
const setIds = sets.map((s) => s.id);
if (setIds.length) {
await db.delete(schema.attempts).where(inArray(schema.attempts.setId, setIds));
await db.delete(schema.questions).where(inArray(schema.questions.setId, setIds));
await db.delete(schema.questionSets).where(inArray(schema.questionSets.id, setIds));
}
const boundListening = await db.select().from(schema.listeningMaterials).where(eq(schema.listeningMaterials.materialId, args.id));
for (const l of boundListening) if (l.audioBlobKey) await ctx.blobs.delete(l.audioBlobKey).catch(() => undefined);
await db.delete(schema.listeningMaterials).where(eq(schema.listeningMaterials.materialId, args.id));
await db.update(schema.speakingAttempts).set({ materialId: null }).where(eq(schema.speakingAttempts.materialId, args.id));
await db.update(schema.writingAttempts).set({ materialId: null }).where(eq(schema.writingAttempts.materialId, args.id));
await db.update(schema.writingDrafts).set({ materialId: null }).where(eq(schema.writingDrafts.materialId, args.id));
await db.delete(schema.guides).where(eq(schema.guides.materialId, args.id));
await db.delete(schema.flashcards).where(eq(schema.flashcards.materialId, args.id));
await db.delete(schema.tutorMessages).where(eq(schema.tutorMessages.materialId, args.id));
await db.delete(schema.materials).where(eq(schema.materials.id, args.id));
if (m?.fileBlobKey) await ctx.blobs.delete(m.fileBlobKey).catch(() => undefined);
ctx.invalidateQueries();
return { ok: true};
},
}),

getMaterial: defineAction({
description: "Returns one material with its latest study guide, flashcards (due first) and question sets.",
request: z.object({ id: z.number().int()}),
response: z.object({
material: materialOut,
guide: z.object({
summary: z.string(),
sections: z.array(z.object({ heading: z.string(), points: z.array(z.string()), example: z.string()})),
keyTerms: z.array(z.object({ term: z.string(), definition: z.string()})),
createdAt: z.string(),
}).nullable(),
flashcards: z.array(z.object({
id: z.number(), front: z.string(), back: z.string(), topic: z.string(),
mastery: z.number(), reviewCount: z.number(), dueAt: z.string().nullable(), due: z.boolean(), intervalDays: z.number(),
})),
sets: z.array(z.object({ id: z.number(), kind: z.string(), title: z.string(), questionCount: z.number(), createdAt: z.string()})),
}),
async handler(ctx, args) {
const profile = await activeProfile(ctx);
const db = ctx.db<typeof schema>();
const now = Date.now();
const [m] = await db.select().from(schema.materials).where(eq(schema.materials.id, args.id));
if (!m || !profile || m.profileId !== profile.id) throw new Error("找不到这份资料，可能已被删除，或不属于当前档案。");
const [guideRows, cards, sets, questions] = await Promise.all([
db.select().from(schema.guides).where(eq(schema.guides.materialId, args.id)).orderBy(desc(schema.guides.id)),
db.select().from(schema.flashcards).where(eq(schema.flashcards.materialId, args.id)),
db.select().from(schema.questionSets).where(eq(schema.questionSets.materialId, args.id)).orderBy(desc(schema.questionSets.id)),
db.select().from(schema.questions).where(eq(schema.questions.profileId, profile.id)),
]);
const sorted = [...cards].sort((a, b) => {
const da = isDue(a.dueAt, now) ? 0 : 1;
const dbb = isDue(b.dueAt, now) ? 0 : 1;
return da - dbb || a.mastery - b.mastery || (a.dueAt?.getTime()?? 0) - (b.dueAt?.getTime()?? 0) || a.id - b.id;
});
const g = guideRows[0];
return {
material: await materialToOut(ctx, m, {
g: guideRows.length, c: cards.length, s: sets.length,
due: cards.filter((c) => isDue(c.dueAt, now)).length,
}),
guide: g ? {
summary: g.summary,
sections: parseJson(g.sectionsJson, [] as { heading: string; points: string[]; example: string}[]),
keyTerms: parseJson(g.keyTermsJson, [] as { term: string; definition: string}[]),
createdAt: g.createdAt.toISOString(),
} : null,
flashcards: sorted.map((c) => ({
id: c.id, front: c.front, back: c.back, topic: c.topic, mastery: c.mastery,
reviewCount: c.reviewCount, dueAt: c.dueAt ? c.dueAt.toISOString() : null,
due: isDue(c.dueAt, now), intervalDays: c.intervalDays,
})),
sets: sets.map((s) => ({ id: s.id, kind: s.kind, title: s.title, questionCount: questions.filter((q) => q.setId === s.id).length, createdAt: s.createdAt.toISOString()})),
};
},
}),

generateGuide: defineAction({
description: "Generates a structured study guide and flashcards from a material with AI and saves them.",
request: z.object({ materialId: z.number().int(), replaceCards: z.boolean().default(false)}),
response: z.object({ cardCount: z.number()}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const [m] = await db.select().from(schema.materials).where(eq(schema.materials.id, args.materialId));
if (!m || m.profileId !== profile.id) throw new Error("找不到这份资料，或它不属于当前档案。");
const result = await aiComplete(ctx, 
`${categoryContext(m)}\n科目：${m.subject}${m.level ? `（${m.level}）` : ""}\n资料标题：${m.title}\n\n学习资料内容：\n${clip(m.sourceText)}\n\n请基于以上资料，并按该考试类别的题型与评分方式组织复习重点（例如 AP 的 FRQ 得分点、雅思 Band 描述、四六级题型分工），（不要编造资料之外的具体事实）生成：一段总览 summary；按知识点分节的复习指南 sections（每节 heading、要点 points、一个帮助理解的 example 例子或例题）；关键术语/公式 keyTerms；以及记忆卡片 flashcards（front 是问题或术语，back 是简洁准确的答案，topic 是所属知识点）。语言与资料一致，资料为中文则用中文。讲解要简单易懂，适合考试复习。`,
{ schema: guideSchema, system: "你是一位耐心的全科学习导师，擅长把教材整理成清晰的复习指南和记忆卡片。", timeout_secs: 120},
);
await db.delete(schema.guides).where(eq(schema.guides.materialId, m.id));
await db.insert(schema.guides).values({
profileId: profile.id, materialId: m.id, summary: result.summary,
sectionsJson: JSON.stringify(result.sections), keyTermsJson: JSON.stringify(result.keyTerms),
});
const existing = await db.select().from(schema.flashcards).where(eq(schema.flashcards.materialId, m.id));
if (args.replaceCards || existing.length === 0) {
if (existing.length) await db.delete(schema.flashcards).where(eq(schema.flashcards.materialId, m.id));
await db.insert(schema.flashcards).values(result.flashcards.map((c) => ({ profileId: profile.id, materialId: m.id, ...c, dueAt: new Date()})));
}
ctx.invalidateQueries();
const cards = await db.select().from(schema.flashcards).where(eq(schema.flashcards.materialId, m.id));
return { cardCount: cards.length};
},
}),

generateTopicMaterial: defineAction({
description: "Generates a study material from just a topic (no upload needed): AI writes syllabus-aligned key points, a study guide, flashcards and optional practice questions, saved as a material.",
request: z.object({
  category: categoryEnum.default("school"),
  subcategory: z.string().trim().max(60).default(""),
  topic: z.string().trim().max(80).default(""),
  units: z.array(z.string().trim().min(1).max(120)).max(12).default([]),
  difficulty: z.enum(["混合", "基础", "中等", "挑战"]).default("混合"),
  questionCount: z.number().int().min(0).max(30).default(10),
  targetScore: z.string().trim().max(30).default(""),
  forceRegenerate: z.boolean().default(false),
}),
response: z.object({ id: z.number(), cardCount: z.number(), setId: z.number().nullable(), source: z.string() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  if (!args.topic && !args.units.length) throw new Error("请填写想复习的主题，或勾选要学的单元。");
  const db = ctx.db<typeof schema>();
  const subject = (args.subcategory || CATEGORY_LABEL[args.category] || args.category).slice(0, 40);
  const topicLabel = args.topic || args.units.join("、").slice(0, 80);
  const topicSchema = z.object({
    sourceText: z.string().min(200),
    summary: z.string(),
    sections: z.array(z.object({
      heading: z.string(), points: z.array(z.string()).min(1).max(8), example: z.string(),
    })).min(2).max(8),
    keyTerms: z.array(z.object({ term: z.string(), definition: z.string() })).max(16),
    flashcards: z.array(z.object({ front: z.string(), back: z.string(), topic: z.string() })).min(4).max(20),
    questions: z.array(z.object({
      qtype: z.enum(["choice", "truefalse", "fill", "short"]),
      stem: z.string(), options: z.array(z.string()).max(4),
      answerIndex: z.number().int().min(-1).max(3), answerText: z.string(),
      acceptableAnswers: z.array(z.string()).max(6),
      explanation: z.string(), mistakeAnalysis: z.string(),
      topic: z.string(), difficulty: z.enum(["基础", "中等", "挑战"]),
    })).max(10),
  });
  const cacheKey = await topicCacheKey([args.category, args.subcategory, args.topic, args.units.join(";"), profile.language, args.questionCount, args.difficulty]);
  const cached = args.forceRegenerate ? null
    : (!args.topic ? seedFor(args.category, args.subcategory, args.units, profile.language) : null) ?? await readTopicCache(ctx, cacheKey);
  const result = cached ?? await aiComplete(ctx, 
    `${categoryContext({ category: args.category, subcategory: args.subcategory, targetScore: args.targetScore, subject })}\n` +
    `学生想直接按主题复习，没有现成资料。主题：「${topicLabel}」${args.units.length ? `，所选官方单元范围：${args.units.join("；")}，内容只覆盖这些单元` : ""}${args.subcategory ? `（${args.subcategory}）` : ""}，难度偏好：${args.difficulty}。\n\n` +
    `请按该考试的大纲与常见考法，生成一份可直接复习的材料：\n` +
    `1. sourceText：该主题的知识要点正文（分小节、含核心定义/公式/易错点/典型例题思路，800-2000 字），开头标注「AI 按主题生成，仅供参考，请与教材/老师要求核对」。\n` +
    `2. summary 总览；sections 分节复习指南（heading、points、example）；keyTerms 关键术语；flashcards 记忆卡片（front 问题、back 简洁答案、topic 知识点）。\n` +
    (args.questionCount > 0
      ? `3. questions：${args.questionCount} 道练习题（混合题型，choice 给 4 个 options 且 answerIndex 为正确下标，fill/short 给 answerText 与 acceptableAnswers，explanation 讲解，mistakeAnalysis 常见错因，difficulty 用基础/中等/挑战）。\n`
      : `3. questions 返回空数组。\n`) +
    `内容须覆盖该主题核心考点，不要编造具体真题出处；不确定的数据用约数并说明。`,
    { schema: topicSchema, system: "你是一位耐心的全科学习导师，擅长按考试大纲把一个主题整理成复习材料。", timeout_secs: 120 },
  );
  const [row] = await db.insert(schema.materials).values({
    profileId: profile.id, title: topicLabel.slice(0, 120), category: args.category,
    subcategory: args.subcategory, targetScore: args.targetScore, examDate: null,
    subject, level: args.difficulty === "混合" ? "" : args.difficulty,
    sourceText: result.sourceText.slice(0, 60000),
  }).returning();
  if (!row) throw new Error("保存资料失败，请重试。");
  await db.insert(schema.guides).values({
    profileId: profile.id, materialId: row.id, summary: result.summary,
    sectionsJson: JSON.stringify(result.sections), keyTermsJson: JSON.stringify(result.keyTerms),
  });
  await db.insert(schema.flashcards).values(
    result.flashcards.map((c) => ({ profileId: profile.id, materialId: row.id, ...c, dueAt: new Date() })),
  );
  let setId: number | null = null;
  if (result.questions.length) {
    const [set] = await db.insert(schema.questionSets).values({
      profileId: profile.id, materialId: row.id, kind: "practice",
      category: args.category, title: `${topicLabel} · 主题练习`.slice(0, 120), subject,
    }).returning();
    if (set) {
      setId = set.id;
      await db.insert(schema.questions).values(result.questions.map((q) => ({
        profileId: profile.id, setId: set.id, stem: q.stem,
        optionsJson: JSON.stringify(q.options), answerIndex: q.answerIndex,
        qtype: q.qtype, answerText: q.answerText,
        acceptableJson: JSON.stringify(q.acceptableAnswers),
        explanation: q.explanation, mistakeAnalysis: q.mistakeAnalysis,
        topic: q.topic, difficulty: q.difficulty,
      })));
    }
  }
  if (!cached) await writeTopicCache(ctx, cacheKey, { interpretedTopic: topicLabel, ...result } as TopicResult);
  ctx.invalidateQueries();
  return { id: row.id, cardCount: result.flashcards.length, setId, source: cached ? (cached.sourceText.includes("预置种子内容") ? "seed" : "cache") : "ai" };
},
}),

startReview: defineAction({
description: "Unified start-review entry: topic, question count, existing material, uploaded/pasted material and a natural-language chatbox request are all optional (at least one required). Rule-parses the chatbox, then one AI call interprets intent and generates guide/cards/questions.",
request: z.object({
  prompt: z.string().trim().max(500).default(""),
  topic: z.string().trim().max(80).default(""),
  units: z.array(z.string().trim().min(1).max(120)).max(12).default([]),
  category: categoryEnum.default("school"),
  subcategory: z.string().trim().max(60).default(""),
  difficulty: z.enum(["混合", "基础", "中等", "挑战"]).default("混合"),
  questionCount: z.number().int().min(0).max(30).nullable().default(null),
  existingMaterialId: z.number().int().nullable().default(null),
  title: z.string().trim().max(120).default(""),
  sourceText: z.string().max(60000).default(""),
  forceRegenerate: z.boolean().default(false),
  file: z.object({
    dataBase64: z.string().max(36_000_000),
    mimeType: z.string().max(100),
    name: z.string().max(200),
  }).nullable().default(null),
}),
response: z.object({
  id: z.number(), cardCount: z.number(), setId: z.number().nullable(),
  tab: z.enum(["guide", "cards", "practice"]), message: z.string(),
}),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const intent = parseChatIntent(args.prompt);
  const hasNewSource = args.sourceText.trim().length >= 20 || !!args.file;
  const hasAny = !!args.prompt || !!args.topic || args.units.length > 0
    || args.existingMaterialId !== null || hasNewSource;
  if (!hasAny) {
    throw new Error("至少填一项再生成：复习主题、已有资料、上传/粘贴资料，或在下方直接说你想复习什么。");
  }
  if (intent.offTopic) {
    throw new Error("听力、口语和作文批改在底部「听口」「写作」页练；这里可以生成复习指南、记忆卡片和练习题。想复习哪个主题？");
  }
  if (intent.refersMaterial && !hasNewSource && args.existingMaterialId === null) {
    throw new Error("你提到了上传的笔记/资料，但还没有选已有资料或上传文件。请在上方选一份已有资料，或上传/粘贴资料后再生成。");
  }
  if (intent.vague && !args.topic && !args.units.length && !hasNewSource && args.existingMaterialId === null) {
    throw new Error("想复习什么呢？可以这样说：「帮我复习 AP Bio 光合作用，出 10 道题」，或在上方填一个主题。");
  }
  const category = (intent.hintCategory ?? args.category) as typeof args.category;
  const subcategory = args.subcategory || intent.hintSubcategory;
  const onlyQuestions = intent.wantsQuestions && !intent.wantsCards && !intent.wantsGuide && !!args.prompt;
  const onlyCards = intent.wantsCards && !intent.wantsQuestions && !intent.wantsGuide && !!args.prompt;
  const wantsGuide = !onlyQuestions && !onlyCards;
  const wantsCards = !onlyQuestions;
  const questionCount = args.questionCount ?? intent.chatCount
    ?? (onlyCards || (intent.wantsGuide && !intent.wantsQuestions && !!args.prompt) ? 0 : 5);

  // Existing material only, nothing else asked: just open it, no AI call.
  let material: MaterialRow | undefined;
  if (args.existingMaterialId !== null && !hasNewSource) {
    [material] = await db.select().from(schema.materials).where(eq(schema.materials.id, args.existingMaterialId));
    if (!material || material.profileId !== profile.id) throw new Error("找不到这份资料，或它不属于当前档案。");
    if (!args.prompt && !args.topic && !args.units.length && args.questionCount === null) {
      const cards = await db.select().from(schema.flashcards).where(eq(schema.flashcards.materialId, material.id));
      return { id: material.id, cardCount: cards.length, setId: null, tab: "guide" as const, message: `已打开《${material.title}》。` };
    }
  }

  // New uploaded/pasted material: extract text and save first so an AI
  // failure never loses the upload (guide can be retried in detail view).
  if (hasNewSource) {
    let sourceText = args.sourceText.trim();
    const file = args.file;
    if (sourceText.length < 20 && file && (file.mimeType === "image/jpeg" || file.mimeType === "image/png")) {
      sourceText = (await aiComplete(ctx, 
        "请把这张学习资料照片中的全部文字准确转录出来，包括公式、定义和例题。保持原有结构，用换行分段。只输出转录内容，不要添加解释。",
        { schema: z.string(), images: [{ dataBase64: file.dataBase64, mimeType: file.mimeType, filename: file.name }] },
      )).trim();
    }
    if (file && file.mimeType === "application/pdf") {
      try {
        const bytes = Uint8Array.from(atob(file.dataBase64), (ch) => ch.charCodeAt(0));
        const pdf = await getDocumentProxy(bytes);
        const extracted = await extractText(pdf, { mergePages: true });
        const pdfText = (Array.isArray(extracted.text) ? extracted.text.join("\n") : extracted.text).trim();
        sourceText = [sourceText, pdfText].filter(Boolean).join("\n\n").slice(0, 60000);
      } catch { /* length check below reports it */ }
      if (sourceText.length < 20) {
        throw new Error("这份 PDF 没有可提取的文字（可能是扫描件）。请把页面拍照上传，或粘贴文字内容。");
      }
    }
    if (sourceText.length < 20) {
      throw new Error("没有读到足够的文字内容。请粘贴资料文字，或上传清晰的笔记照片 / 带文字层的 PDF。");
    }
    const subject = (subcategory || CATEGORY_LABEL[category] || category).slice(0, 40);
    const title = (args.title || args.topic || file?.name.replace(/\.[^.]+$/, "") || "我的复习资料").slice(0, 120);
    const [row] = await db.insert(schema.materials).values({
      profileId: profile.id, title, category, subcategory,
      targetScore: "", examDate: null, subject,
      level: args.difficulty === "混合" ? "" : args.difficulty, sourceText,
      fileMime: file?.mimeType ?? null, fileName: file?.name ?? null,
    }).returning();
    if (!row) throw new Error("保存资料失败，请重试。");
    material = row;
    if (file) {
      // Best-effort blob copy: text is already extracted, storage may be off.
      try {
        const bytes = Uint8Array.from(atob(file.dataBase64), (ch) => ch.charCodeAt(0));
        const key = `materials/${row.id}/${file.name.replace(/[^\w.\-]+/g, "_")}`;
        if (await ctx.blobs.put(key, bytes, { contentType: file.mimeType })) {
          await db.update(schema.materials).set({ fileBlobKey: key }).where(eq(schema.materials.id, row.id));
        }
      } catch { /* extracted text is saved; original file copy is optional */ }
    }
  }

  const subject = (subcategory || material?.subcategory || material?.subject || CATEGORY_LABEL[category] || category).slice(0, 40);
  const focusLabel = args.topic || args.units.join("、") || material?.title || "";
  const fullSchema = z.object({
    interpretedTopic: z.string().max(80),
    sourceText: z.string(),
    summary: z.string(),
    sections: z.array(z.object({
      heading: z.string(), points: z.array(z.string()).min(1).max(8), example: z.string(),
    })).max(8),
    keyTerms: z.array(z.object({ term: z.string(), definition: z.string() })).max(16),
    flashcards: z.array(z.object({ front: z.string(), back: z.string(), topic: z.string() })).max(20),
    questions: z.array(startQuestionSchema).max(20),
  });
  // Hot-topic cache / AP seed: identical topic-only requests reuse prior
  // content with zero AI calls (unless forceRegenerate).
  const cacheable = !material && !hasNewSource && !args.prompt && (!!args.topic || args.units.length > 0);
  const cacheKey = cacheable
    ? await topicCacheKey([category, subcategory, args.topic, args.units.join(";"), profile.language, questionCount, args.difficulty])
    : "";
  let cacheSource = "";
  let cached: TopicResult | null = null;
  if (cacheable && !args.forceRegenerate) {
    cached = (!args.topic ? seedFor(category, subcategory, args.units, profile.language) : null) ?? await readTopicCache(ctx, cacheKey);
    if (cached) cacheSource = cached.sourceText.includes("预置种子内容") ? "预置内容" : "热门主题缓存";
  }
  const result = cached ?? await aiComplete(ctx, 
    `${categoryContext({ category, subcategory, targetScore: material?.targetScore ?? "", subject })}\n` +
    (args.prompt ? `学生的原话需求：「${args.prompt}」请先理解他想复习什么、想要指南/卡片/练习中的哪些，再按需求生成；interpretedTopic 填你理解的复习主题（简短）。\n` : `interpretedTopic 填复习主题。\n`) +
    (focusLabel ? `复习主题/范围：「${focusLabel}」${args.units.length ? `，所选官方单元：${args.units.join("；")}，内容只覆盖这些单元` : ""}。\n` : "") +
    `难度偏好：${args.difficulty}。\n` +
    (material
      ? `资料标题：${material.title}\n学习资料内容：\n${clip(material.sourceText)}\n请基于以上资料生成（不要编造资料之外的具体事实），sourceText 返回空字符串。\n`
      : `学生没有现成资料。请按该考试大纲与常见考法生成：sourceText 为知识要点正文（分小节、含核心定义/公式/易错点/典型例题思路，800-2000 字），开头标注「AI 按主题生成，仅供参考，请与教材/老师要求核对」。\n`) +
    (wantsGuide ? `生成 summary 总览、sections 分节复习指南（heading、points、example）、keyTerms 关键术语。\n` : `summary 返回空字符串，sections 与 keyTerms 返回空数组。\n`) +
    (wantsCards ? `生成 flashcards 记忆卡片（front 问题、back 简洁答案、topic 知识点）。\n` : `flashcards 返回空数组。\n`) +
    (questionCount > 0
      ? `生成 questions 共 ${questionCount} 道练习题（混合题型：choice 给 4 个 options 且 answerIndex 为正确下标；truefalse options 为 ["正确","错误"]；fill/short 给 answerText 与 acceptableAnswers；explanation 讲解，mistakeAnalysis 常见错因，difficulty 用基础/中等/挑战）。\n`
      : `questions 返回空数组。\n`) +
    `不要编造具体真题出处；不确定的数据用约数并说明。`,
    { schema: fullSchema, system: "你是一位耐心的全科学习导师，擅长理解学生的复习需求并按考试大纲整理复习材料。", timeout_secs: 150 },
  );
  if (cacheable && !cached) {
    await writeTopicCache(ctx, cacheKey, { ...result, questions: result.questions.slice(0, 10) } as TopicResult);
  }
  const validQuestions = result.questions.filter((q) => {
    if (q.qtype === "choice") return q.options.length === 4 && q.answerIndex >= 0 && q.answerIndex <= 3;
    if (q.qtype === "truefalse") return q.answerIndex === 0 || q.answerIndex === 1;
    return q.answerText.trim().length > 0;
  });
  if (questionCount > 0 && validQuestions.length < Math.max(1, Math.floor(questionCount / 2))) {
    throw new Error("AI 生成的题目格式有问题，请再试一次。");
  }

  if (!material) {
    const title = (result.interpretedTopic || focusLabel || "主题复习").slice(0, 120);
    const [row] = await db.insert(schema.materials).values({
      profileId: profile.id, title, category, subcategory,
      targetScore: "", examDate: null, subject,
      level: args.difficulty === "混合" ? "" : args.difficulty,
      sourceText: (result.sourceText || result.summary).slice(0, 60000),
    }).returning();
    if (!row) throw new Error("保存资料失败，请重试。");
    material = row;
  }
  if (wantsGuide && result.summary) {
    await db.delete(schema.guides).where(eq(schema.guides.materialId, material.id));
    await db.insert(schema.guides).values({
      profileId: profile.id, materialId: material.id, summary: result.summary,
      sectionsJson: JSON.stringify(result.sections), keyTermsJson: JSON.stringify(result.keyTerms),
    });
  }
  const existingCards = await db.select().from(schema.flashcards).where(eq(schema.flashcards.materialId, material.id));
  if (wantsCards && result.flashcards.length) {
    if (onlyCards) await db.delete(schema.flashcards).where(eq(schema.flashcards.materialId, material.id));
    if (onlyCards || existingCards.length === 0 || args.topic || args.prompt || hasNewSource) {
      await db.insert(schema.flashcards).values(
        result.flashcards.map((c) => ({ profileId: profile.id, materialId: material.id, ...c, dueAt: new Date() })),
      );
    }
  }
  let setId: number | null = null;
  if (validQuestions.length) {
    const [set] = await db.insert(schema.questionSets).values({
      profileId: profile.id, materialId: material.id,
      kind: intent.mockExam ? "exam" : "practice", category,
      title: `${result.interpretedTopic || material.title} · ${intent.mockExam ? "模拟考试" : "练习"}`.slice(0, 120),
      subject, timeLimitSec: intent.mockExam ? validQuestions.length * 120 : null,
    }).returning();
    if (set) {
      setId = set.id;
      await db.insert(schema.questions).values(validQuestions.map((q) => ({
        profileId: profile.id, setId: set.id, stem: q.stem,
        optionsJson: JSON.stringify(q.qtype === "truefalse" ? ["正确", "错误"] : q.qtype === "choice" ? q.options : []),
        answerIndex: q.qtype === "fill" || q.qtype === "short" ? -1 : q.answerIndex,
        qtype: q.qtype, answerText: q.answerText,
        acceptableJson: JSON.stringify(q.acceptableAnswers),
        explanation: q.explanation, mistakeAnalysis: q.mistakeAnalysis,
        topic: q.topic, difficulty: q.difficulty,
      })));
    }
  }
  ctx.invalidateQueries();
  const allCards = await db.select().from(schema.flashcards).where(eq(schema.flashcards.materialId, material.id));
  const made = [
    wantsGuide ? "复习指南" : "",
    wantsCards ? `${result.flashcards.length} 张卡片` : "",
    validQuestions.length ? `${validQuestions.length} 道练习题` : "",
  ].filter(Boolean).join("、");
  return {
    id: material.id, cardCount: allCards.length, setId,
    tab: (onlyQuestions ? "practice" : onlyCards ? "cards" : "guide") as "guide" | "cards" | "practice",
    message: `已按「${result.interpretedTopic || material.title}」生成${made}。${cacheSource ? `（来自${cacheSource}，未消耗 AI 额度；勾选强制重新生成可生成新版）` : ""}`,
  };
},
}),

generateQuestions: defineAction({
description: "Generates mixed-type practice questions, a mock exam, weak-topic drills or similar-to-mistake questions with AI and saves the set.",
request: z.object({
materialId: z.number().int().nullable().default(null),
kind: z.enum(["practice", "exam", "mistake_retry", "weak_focus"]),
count: z.number().int().min(1).max(30).default(10),
topic: z.string().trim().max(80).default(""),
difficulty: z.enum(["混合", "基础", "中等", "挑战"]).default("混合"),
types: z.enum(["mixed", "choice"]).default("mixed"),
}),
response: z.object({ setId: z.number()}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
let material: MaterialRow | undefined;
if (args.materialId) {
[material] = await db.select().from(schema.materials).where(eq(schema.materials.id, args.materialId));
if (material && material.profileId !== profile.id) throw new Error("这份资料不属于当前档案。");
}
const weak = (await weakTopics(ctx, profile.id)).filter((t) => t.wrong > 0);
let focus = args.topic;
if (args.kind === "weak_focus" && !focus) focus = weak.slice(0, 3).map((t) => t.topic).join("、");
if (!material && weak[0]?.materialId) {
[material] = await db.select().from(schema.materials).where(eq(schema.materials.id, weak[0].materialId));
}
if (!material) {
const [latest] = await db.select().from(schema.materials).where(eq(schema.materials.profileId, profile.id)).orderBy(desc(schema.materials.id)).limit(1);
material = latest;
}
if (!material) throw new Error("请先上传或粘贴一份学习资料，再生成题目。");

let mistakeContext = "";
if (args.kind === "mistake_retry" || args.kind === "weak_focus") {
const wrong = await db.select({ stem: schema.questions.stem, topic: schema.questions.topic})
.from(schema.attempts)
.innerJoin(schema.questions, eq(schema.attempts.questionId, schema.questions.id))
.where(and(eq(schema.attempts.correct, 0), eq(schema.attempts.profileId, profile.id)))
.orderBy(desc(schema.attempts.id)).limit(8);
if (wrong.length) mistakeContext = `\n学生最近答错的题目（请针对这些薄弱点出同类变式题，不要原题照抄）：\n${wrong.map((w) => `- [${w.topic}] ${w.stem}`).join("\n")}`;
}
const kindLabel = { practice: "专项练习", exam: "模拟考试", mistake_retry: "错题同类练习", weak_focus: "薄弱知识点强化练习"}[args.kind];
const typeRule = args.types === "choice"
? "全部为四选一选择题（qtype=choice，options 恰好 4 个，answerIndex 为正确选项下标 0-3，answerText 填正确选项的文字，acceptableAnswers 为空数组）。"
: "题型混合搭配，大致比例：四选一选择题约一半，判断题、填空题、简答题各占一部分（题目少时至少包含选择题和另外一种题型）。各题型字段要求：choice 时 options 恰好 4 个、answerIndex 0-3、answerText 填正确选项文字；truefalse 时 options 恰好为 [\"正确\",\"错误\"]、answerIndex 0 表示正确 1 表示错误、answerText 填「正确」或「错误」；fill 时题干中用 ____ 表示空缺，options 为空数组、answerIndex 为 -1、answerText 填标准答案（尽量简短唯一），acceptableAnswers 列出其他可接受的写法（同义词、带/不带单位等）；short 时 options 为空数组、answerIndex 为 -1、answerText 填参考答案要点（1-3 句），acceptableAnswers 为空数组。";
const result = await aiComplete(ctx, 
`${categoryContext(material)}\n科目：${material.subject}${material.level ? `（${material.level}）` : ""}\n资料标题：${material.title}\n\n学习资料内容：\n${clip(material.sourceText)}\n${mistakeContext}\n\n请生成一套「${kindLabel}」，共 ${args.count} 道题。${typeRule}${focus ? `重点覆盖知识点：${focus}。` : ""}难度要求：${args.difficulty}。每题包含题干 stem、逐步讲解 explanation（简单易懂、讲清为什么对）、mistakeAnalysis（学生容易为什么答错、如何避免）、所属知识点 topic、难度 difficulty。题目必须能从资料内容推出，不要编造资料之外的具体事实；语言与资料一致。title 给这套题起一个简短标题。`,
{ schema: questionsSchema, system: "你是一位经验丰富的全科教师，擅长根据教材出高质量混合题型题目并讲解错因。", timeout_secs: 180},
);
const valid = result.questions.filter((q) => {
if (q.qtype === "choice") return q.options.length === 4 && q.answerIndex >= 0 && q.answerIndex <= 3;
if (q.qtype === "truefalse") return q.answerIndex === 0 || q.answerIndex === 1;
return q.answerText.trim().length > 0;
});
if (valid.length < Math.max(1, Math.floor(args.count / 2))) {
throw new Error("AI 生成的题目格式有问题，请再试一次。");
}
const [set] = await db.insert(schema.questionSets).values({
        profileId: profile.id,
        materialId: material.id, kind: args.kind, category: material.category, title: result.title || `${material.title} · ${kindLabel}`,
        subject: material.subcategory || material.subject, timeLimitSec: args.kind === "exam" ? valid.length * 120 : null,
}).returning();
if (!set) throw new Error("保存题目失败，请重试。");
await db.insert(schema.questions).values(valid.map((q) => ({
profileId: profile.id, setId: set.id, stem: q.stem,
optionsJson: JSON.stringify(q.qtype === "truefalse" ? ["正确", "错误"] : q.qtype === "choice" ? q.options : []),
answerIndex: q.qtype === "fill" || q.qtype === "short" ? -1 : q.answerIndex,
qtype: q.qtype, answerText: q.answerText, acceptableJson: JSON.stringify(q.acceptableAnswers),
explanation: q.explanation, mistakeAnalysis: q.mistakeAnalysis, topic: q.topic, difficulty: q.difficulty,
})));
ctx.invalidateQueries();
return { setId: set.id};
},
}),

getQuestionSet: defineAction({
description: "Returns a question set's questions without answers, for practice or exam taking.",
request: z.object({ id: z.number().int()}),
response: z.object({
      id: z.number(), kind: z.string(), category: z.string(), title: z.string(), subject: z.string(),
materialId: z.number().nullable(), timeLimitSec: z.number().nullable(),
questions: z.array(z.object({
id: z.number(), qtype: z.string(), stem: z.string(), options: z.array(z.string()), topic: z.string(), difficulty: z.string(),
})),
}),
async handler(ctx, args) {
const profile = await activeProfile(ctx);
const db = ctx.db<typeof schema>();
const [set] = await db.select().from(schema.questionSets).where(eq(schema.questionSets.id, args.id));
if (!set || !profile || set.profileId !== profile.id) throw new Error("找不到这套题，或它不属于当前档案。");
const qs = await db.select().from(schema.questions).where(eq(schema.questions.setId, args.id)).orderBy(asc(schema.questions.id));
return {
        id: set.id, kind: set.kind, category: set.category, title: set.title, subject: set.subject,
materialId: set.materialId, timeLimitSec: set.timeLimitSec,
questions: qs.map((q) => ({ id: q.id, qtype: q.qtype, stem: q.stem, options: parseJson<string[]>(q.optionsJson, []), topic: q.topic, difficulty: q.difficulty})),
};
},
}),

submitAnswer: defineAction({
description: "Records one practice answer (choice, true/false, fill-in or short answer) and returns grading with explanation.",
request: z.object({
questionId: z.number().int(),
chosenIndex: z.number().int().min(-1).max(3).default(-1),
chosenText: z.string().max(2000).default(""),
durationSec: z.number().int().min(0).max(3600).default(0),
}),
response: z.object({
correct: z.boolean(), answerIndex: z.number(), correctAnswerText: z.string(), feedback: z.string(),
explanation: z.string(), mistakeAnalysis: z.string(), topic: z.string(),
}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const [q] = await db.select().from(schema.questions).where(eq(schema.questions.id, args.questionId));
if (!q || q.profileId !== profile.id) throw new Error("找不到这道题，或它不属于当前档案。");
let correct = false;
let feedback = "";
if (q.qtype === "fill") correct = fillCorrect(q.answerText, q.acceptableJson, args.chosenText);
else if (q.qtype === "short") {
const graded = await gradeShortAnswers(ctx, [{ questionId: q.id, stem: q.stem, reference: q.answerText, given: args.chosenText}]);
const g = graded.get(q.id);
correct = g?.correct?? false;
feedback = g?.feedback?? "";
} else correct = args.chosenIndex === q.answerIndex;
await db.insert(schema.attempts).values({
profileId: profile.id, questionId: q.id, setId: q.setId, chosenIndex: args.chosenIndex, chosenText: args.chosenText,
correct: correct ? 1 : 0, durationSec: args.durationSec,
});
if (!correct && q.mistakeMasteredAt) {
await db.update(schema.questions).set({ mistakeMasteredAt: null}).where(eq(schema.questions.id, q.id));
}
ctx.invalidateQueries();
return {
correct, answerIndex: q.answerIndex, correctAnswerText: correctAnswerText(q), feedback,
explanation: q.explanation, mistakeAnalysis: q.mistakeAnalysis, topic: q.topic,
};
},
}),

submitExam: defineAction({
description: "Records a whole mock-exam submission and returns the score with per-question explanations.",
request: z.object({
setId: z.number().int(),
answers: z.array(z.object({
questionId: z.number().int(),
chosenIndex: z.number().int().min(-1).max(3),
chosenText: z.string().max(2000).default(""),
})).max(30),
durationSec: z.number().int().min(0).max(14400).default(0),
}),
response: z.object({
score: z.number(), total: z.number(),
results: z.array(z.object({
questionId: z.number(), qtype: z.string(), stem: z.string(), options: z.array(z.string()),
chosenIndex: z.number(), chosenText: z.string(), answerIndex: z.number(), correctAnswerText: z.string(),
correct: z.boolean(), feedback: z.string(),
explanation: z.string(), mistakeAnalysis: z.string(), topic: z.string(),
})),
}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const [set] = await db.select().from(schema.questionSets).where(eq(schema.questionSets.id, args.setId));
if (!set || set.profileId !== profile.id) throw new Error("找不到这套题，或它不属于当前档案。");
const qs = await db.select().from(schema.questions).where(eq(schema.questions.setId, args.setId)).orderBy(asc(schema.questions.id));
if (!qs.length) throw new Error("这套题没有题目。");
const chosen = new Map(args.answers.map((a) => [a.questionId, a]));
const shortItems = qs.filter((q) => q.qtype === "short").map((q) => ({
questionId: q.id, stem: q.stem, reference: q.answerText, given: chosen.get(q.id)?.chosenText?? "",
}));
const shortGrades = shortItems.length ? await gradeShortAnswers(ctx, shortItems) : new Map<number, { correct: boolean; feedback: string}>();
const perQ = Math.round(args.durationSec / qs.length);
const results = qs.map((q) => {
const a = chosen.get(q.id);
const chosenIndex = a?.chosenIndex?? -1;
const chosenText = a?.chosenText?? "";
let correct = false;
let feedback = "";
if (q.qtype === "fill") correct = fillCorrect(q.answerText, q.acceptableJson, chosenText);
else if (q.qtype === "short") {
const g = shortGrades.get(q.id);
correct = g?.correct?? false;
feedback = g?.feedback?? "";
} else correct = chosenIndex === q.answerIndex;
return {
questionId: q.id, qtype: q.qtype, stem: q.stem, options: parseJson<string[]>(q.optionsJson, []),
chosenIndex, chosenText, answerIndex: q.answerIndex, correctAnswerText: correctAnswerText(q),
correct, feedback, explanation: q.explanation, mistakeAnalysis: q.mistakeAnalysis, topic: q.topic,
};
});
await db.insert(schema.attempts).values(results.map((r) => ({
profileId: profile.id, questionId: r.questionId, setId: args.setId, chosenIndex: r.chosenIndex, chosenText: r.chosenText,
correct: r.correct ? 1 : 0, durationSec: perQ,
})));
const unmaster = results.filter((r) => !r.correct).map((r) => r.questionId);
if (unmaster.length) {
await db.update(schema.questions).set({ mistakeMasteredAt: null}).where(inArray(schema.questions.id, unmaster));
}
ctx.invalidateQueries();
return { score: results.filter((r) => r.correct).length, total: results.length, results};
},
}),

reviewFlashcard: defineAction({
description: "Records a spaced-repetition rating (again/hard/good) for a flashcard and schedules its next review.",
request: z.object({ id: z.number().int(), rating: z.enum(["again", "hard", "good"])}),
response: z.object({ mastery: z.number(), dueAt: z.string(), intervalDays: z.number(), nextLabel: z.string()}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const [card] = await db.select().from(schema.flashcards).where(eq(schema.flashcards.id, args.id));
if (!card || card.profileId !== profile.id) throw new Error("找不到这张卡片，或它不属于当前档案。");
const now = Date.now();
let mastery = card.mastery;
let intervalDays: number;
let nextLabel: string;
if (args.rating === "again") {
mastery = Math.max(0, card.mastery - 1);
intervalDays = 0;
nextLabel = "10 分钟后";
} else if (args.rating === "hard") {
intervalDays = card.intervalDays > 0 ? Math.max(1, Math.round(card.intervalDays * 1.2 * 10) / 10) : 1;
nextLabel = intervalDays <= 1 ? "明天" : `${Math.round(intervalDays)} 天后`;
} else {
mastery = Math.min(3, card.mastery + 1);
intervalDays = card.intervalDays <= 0 ? 1
: card.intervalDays < 3 ? 3
: card.intervalDays < 7 ? 7
: card.intervalDays < 14 ? 14
: Math.min(60, Math.round(card.intervalDays * 2));
nextLabel = intervalDays <= 1 ? "明天" : `${intervalDays} 天后`;
}
const dueAt = new Date(now + (args.rating === "again" ? 10 * 60 * 1000 : intervalDays * 24 * 3600 * 1000));
await db.update(schema.flashcards)
.set({ mastery, intervalDays, dueAt, reviewCount: card.reviewCount + 1, lastReviewedAt: new Date(now)})
.where(eq(schema.flashcards.id, args.id));
ctx.invalidateQueries();
return { mastery, dueAt: dueAt.toISOString(), intervalDays, nextLabel};
},
}),

listMistakes: defineAction({
description: "Lists mistakes (latest attempt wrong) with correct answers, explanations and mastered flags.",
request: z.object({}),
response: z.object({
mistakes: z.array(z.object({
questionId: z.number(), setId: z.number(), materialId: z.number().nullable(),
        subject: z.string(), category: z.string(), qtype: z.string(), stem: z.string(), options: z.array(z.string()),
chosenIndex: z.number(), chosenText: z.string(), answerIndex: z.number(), correctAnswerText: z.string(),
explanation: z.string(), mistakeAnalysis: z.string(), topic: z.string(), answeredAt: z.string(), mastered: z.boolean(),
})),
}),
async handler(ctx) {
const profile = await activeProfile(ctx);
if (!profile) return { mistakes: [] };
const db = ctx.db<typeof schema>();
const rows = await db.select({
        question: schema.questions, materialId: schema.questionSets.materialId, subject: schema.questionSets.subject, category: schema.questionSets.category,
chosenIndex: schema.attempts.chosenIndex, chosenText: schema.attempts.chosenText,
correct: schema.attempts.correct, answeredAt: schema.attempts.answeredAt,
}).from(schema.attempts)
.innerJoin(schema.questions, eq(schema.attempts.questionId, schema.questions.id))
.innerJoin(schema.questionSets, eq(schema.attempts.setId, schema.questionSets.id))
.where(eq(schema.attempts.profileId, profile.id))
.orderBy(desc(schema.attempts.id));
const seen = new Set<number>();
const mistakes = [];
for (const r of rows) {
const q = r.question;
if (seen.has(q.id)) continue;
seen.add(q.id);
if (r.correct) continue;
mistakes.push({
          questionId: q.id, setId: q.setId, materialId: r.materialId, subject: r.subject, category: r.category,
qtype: q.qtype, stem: q.stem, options: parseJson<string[]>(q.optionsJson, []),
chosenIndex: r.chosenIndex, chosenText: r.chosenText, answerIndex: q.answerIndex,
correctAnswerText: correctAnswerText(q),
explanation: q.explanation, mistakeAnalysis: q.mistakeAnalysis, topic: q.topic,
answeredAt: r.answeredAt.toISOString(), mastered: !!q.mistakeMasteredAt,
});
}
return { mistakes: mistakes.slice(0, 80)};
},
}),

markMistake: defineAction({
description: "Marks a mistake as mastered (or un-marks it) without deleting its history.",
request: z.object({ questionId: z.number().int(), mastered: z.boolean()}),
response: z.object({ ok: z.boolean()}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
await db.update(schema.questions)
.set({ mistakeMasteredAt: args.mastered ? new Date() : null})
.where(and(eq(schema.questions.id, args.questionId), eq(schema.questions.profileId, profile.id)));
ctx.invalidateQueries();
return { ok: true};
},
}),

getTutor: defineAction({
description: "Returns recent AI tutor conversation messages.",
request: z.object({}),
response: z.object({
messages: z.array(z.object({ id: z.number(), materialId: z.number().nullable(), role: z.string(), content: z.string(), createdAt: z.string()})),
}),
async handler(ctx) {
const profile = await activeProfile(ctx);
if (!profile) return { messages: [] };
const db = ctx.db<typeof schema>();
const rows = await db.select().from(schema.tutorMessages).where(eq(schema.tutorMessages.profileId, profile.id)).orderBy(desc(schema.tutorMessages.id)).limit(60);
return { messages: rows.reverse().map((r) => ({ id: r.id, materialId: r.materialId, role: r.role, content: r.content, createdAt: r.createdAt.toISOString()}))};
},
}),

askTutor: defineAction({
description: "Asks the AI tutor in a chosen mode (simple/example/steps/quiz), grounded in a bound material with citations when possible.",
request: z.object({
materialId: z.number().int().nullable().default(null),
question: z.string().trim().min(1, "请输入你的问题").max(2000),
mode: z.enum(["auto", "simple", "example", "steps", "quiz"]).default("auto"),
}),
response: z.object({ answer: z.string()}),
async handler(ctx, args) {
const profile = await activeProfile(ctx); // guests may ask, but nothing is saved
const db = ctx.db<typeof schema>();
let context = "";
let materialTitle = "";
if (args.materialId && profile) {
const [m] = await db.select().from(schema.materials).where(eq(schema.materials.id, args.materialId));
if (m && m.profileId === profile.id) {
materialTitle = m.title;
          context = `\n${categoryContext(m)}\n学生正在复习的资料《${m.title}》（${m.subject}）内容节选：\n${clip(m.sourceText, 6000)}\n`;
}
}
const weak = profile ? (await weakTopics(ctx, profile.id)).filter((t) => t.wrong > 0).slice(0, 3) : [];
const weakText = weak.length ? `\n学生目前的薄弱知识点：${weak.map((t) => `${t.subject}·${t.topic}`).join("、")}。讲解时可以适当联系这些弱点。` : "";
const history = profile ? await db.select().from(schema.tutorMessages).where(eq(schema.tutorMessages.profileId, profile.id)).orderBy(desc(schema.tutorMessages.id)).limit(6) : [];
const historyText = history.reverse().map((h) => `${h.role === "user" ? "学生" : "导师"}：${clip(h.content, 500)}`).join("\n");
const modeRule = {
auto: "先给核心结论，再分步骤讲解，必要时举一个贴近生活的例子，最后用一句话总结或留一个小练习让学生自检。",
simple: "用最简单的话解释，像讲给第一次接触的人听：先一句话说清核心，再用日常语言展开，避免术语堆砌，术语出现时立刻解释。",
example: "重点用一个贴近学生生活的具体例子讲清这个知识点：先点出核心概念，再完整走一遍例子，最后指出例子和知识点一一对应的地方。",
steps: "分步讲解：把过程拆成编号步骤，每一步只做一件事并说明为什么这样做，最后总结关键一步和常见出错点。",
quiz: "根据学生的问题（或所绑定资料的核心内容）出一道小练习题：先只给出题目和作答提示，不要直接公布答案；题后附一行「想好后告诉我你的答案，我来批改」。如果学生其实已经在回答上一道题，则先批改他的答案再决定是否出新题。",
}[args.mode];
const citeRule = materialTitle
? `回答尽量依据上面资料《${materialTitle}》的内容，并在相关结论后用「（资料依据：……）」简短引用或概括资料中的原话/要点；资料里没有的内容要明确说明「资料中未提及，以下是通用知识」。`
: "不要编造具体事实；不确定的地方要说明。";
const answer = await aiComplete(ctx, 
`${context}${weakText}\n${historyText ? `最近对话：\n${historyText}\n` : ""}\n学生的问题：${args.question}\n\n请用简单易懂的语言回答。${modeRule}${citeRule}用学生提问的语言回答。`,
{ schema: z.string(), system: "你是一位耐心、善于把复杂知识讲简单的全科 AI 导师。", timeout_secs: 120},
);
if (profile) {
await db.insert(schema.tutorMessages).values([
{ profileId: profile.id, materialId: args.materialId, role: "user" as const, content: args.question},
{ profileId: profile.id, materialId: args.materialId, role: "assistant" as const, content: answer},
]);
}
ctx.invalidateQueries();
return { answer};
},
}),

generateListening: defineAction({
description: "Generates a listening passage (dialogue/lecture/news/discussion) with speaker lines and questions for real audio playback practice, optionally bound to a material.",
request: z.object({
materialId: z.number().int().nullable().default(null),
category: categoryEnum.default("toefl"),
subcategory: z.string().trim().max(60).default(""),
scenario: z.enum(["对话", "讲座", "新闻/公告", "学术讨论", "访谈", "日常场景"]).default("对话"),
difficulty: z.enum(["基础", "中等", "挑战"]).default("中等"),
topic: z.string().trim().max(80).default(""),
count: z.number().int().min(3).max(10).default(5),
language: z.enum(["en-US", "en-GB", "zh-CN"]).default("en-US"),
}),
response: z.object({ listeningId: z.number() }),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
let material: MaterialRow | undefined;
if (args.materialId) {
  [material] = await db.select().from(schema.materials).where(eq(schema.materials.id, args.materialId));
  if (material && material.profileId !== profile.id) throw new Error("这份资料不属于当前档案。");
}
const cat = material?.category ?? args.category;
const sub = material?.subcategory || args.subcategory;
const ctxLine = categoryContext({ category: cat, subcategory: sub, targetScore: material?.targetScore ?? "", subject: material?.subject ?? "" });
const langRule = args.language === "zh-CN"
? "听力材料用中文（普通话）撰写，题目与讲解用中文。"
: `听力材料用${args.language === "en-GB" ? "英式英语" : "美式英语"}撰写（拼写与表达习惯与之匹配），题目用英文，讲解与错因用中文。`;
const result = await aiComplete(ctx, 
`${ctxLine}\n请为「${CATEGORY_LABEL[cat] ?? cat}${sub ? ` · ${sub}` : ""}」生成一段真实听力练习材料，场景类型：${args.scenario}，难度：${args.difficulty}${args.topic ? `，主题：${args.topic}` : ""}。${langRule}\n${material ? `学生资料《${material.title}》内容节选（听力内容应围绕这些知识点展开，不要编造资料之外的具体事实）：\n${clip(material.sourceText, 6000)}\n` : ""}要求：lines 为分角色台词，每行含 speaker（说话人，如 Woman / Man / Professor / Narrator）和 text（该句原文，适合朗读，不要包含舞台说明）；总长度约 ${args.difficulty === "基础" ? "120-180" : args.difficulty === "挑战" ? "320-450" : "220-320"} 词（中文按字数约 1.5 倍），信息密度与该考试听力一致，包含可考查的细节、数字、态度或推理线索。questions 共 ${args.count} 道四选一选择题，只能靠听懂材料作答（不要出现材料中没提到的信息），每题含 stem、options（恰好 4 个）、answerIndex、explanation（逐步讲解并引用听力中的依据）、mistakeAnalysis（容易听错/选错的原因）、topic（考查点，如 细节定位/主旨/推理/态度）、difficulty。keyPhrases 列出 4-8 个重点词句（phrase + 中文 meaning）。title 给材料起简短标题。`,
{
schema: z.object({
title: z.string(),
lines: z.array(z.object({ speaker: z.string(), text: z.string() })).min(4).max(40),
keyPhrases: z.array(z.object({ phrase: z.string(), meaning: z.string() })).max(10),
questions: z.array(z.object({
stem: z.string(), options: z.array(z.string()).length(4),
answerIndex: z.number().int().min(0).max(3),
explanation: z.string(), mistakeAnalysis: z.string(), topic: z.string(),
difficulty: z.enum(["基础", "中等", "挑战"]),
})).min(1).max(10),
}),
system: "你是一位听力考试命题专家，熟悉 TOEFL、IELTS、CET-4/6、高考英语等听力题型与难度。",
timeout_secs: 180,
},
);
if (result.questions.length < Math.max(1, Math.floor(args.count / 2))) throw new Error("AI 生成的听力题目不完整，请再试一次。");
const [set] = await db.insert(schema.questionSets).values({
profileId: profile.id,
materialId: material?.id ?? null, kind: "listening", category: cat,
title: `听力 · ${result.title}`, subject: sub || "听力",
}).returning();
if (!set) throw new Error("保存听力失败，请重试。");
await db.insert(schema.questions).values(result.questions.map((q) => ({
profileId: profile.id, setId: set.id, stem: q.stem, optionsJson: JSON.stringify(q.options), answerIndex: q.answerIndex,
qtype: "choice" as const, answerText: q.options[q.answerIndex] ?? "", acceptableJson: "[]",
explanation: q.explanation, mistakeAnalysis: q.mistakeAnalysis, topic: `听力·${q.topic}`, difficulty: q.difficulty,
})));
const [row] = await db.insert(schema.listeningMaterials).values({
profileId: profile.id, materialId: material?.id ?? null, setId: set.id, category: cat, subcategory: sub,
title: result.title, scenario: args.scenario, difficulty: args.difficulty, language: args.language,
source: "generated", linesJson: JSON.stringify(result.lines), keyPhrasesJson: JSON.stringify(result.keyPhrases),
}).returning();
if (!row) throw new Error("保存听力失败，请重试。");
ctx.invalidateQueries();
return { listeningId: row.id };
},
}),

createListeningUpload: defineAction({
description: "Saves the student's own audio file for listening practice; with a pasted transcript it also generates questions, without one it clearly stays audio-only (no server transcription).",
request: z.object({
title: z.string().trim().min(1, "请填写听力标题").max(120),
category: categoryEnum.default("custom"),
subcategory: z.string().trim().max(60).default(""),
transcript: z.string().max(30000).default(""),
count: z.number().int().min(3).max(10).default(5),
audio: z.object({
dataBase64: z.string().max(36_000_000),
mimeType: z.string().max(100),
name: z.string().max(200),
}),
}),
response: z.object({ listeningId: z.number(), hasQuestions: z.boolean() }),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
if (!args.audio.mimeType.startsWith("audio/")) throw new Error("请选择音频文件（mp3、m4a、wav 等）。");
const transcript = args.transcript.trim();
let lines: { speaker: string; text: string }[] = [];
let keyPhrases: { phrase: string; meaning: string }[] = [];
let setId: number | null = null;
if (transcript.length >= 40) {
const result = await aiComplete(ctx, 
`下面是学生上传音频的听力稿。请：1) 把它切成分角色台词 lines（能判断说话人就标注，如 Woman/Man/Narrator，不能判断用 Narrator；逐句切分，不要改写原文）；2) 基于听力稿出 ${args.count} 道四选一听力理解题 questions（stem、options 恰好 4 个、answerIndex、explanation 引用稿中依据、mistakeAnalysis、topic 考查点、difficulty），题目语言与听力稿一致、讲解用中文；3) keyPhrases 重点词句 4-8 个（phrase + 中文 meaning）。\n\n听力稿：\n${clip(transcript)}`,
{
schema: z.object({
lines: z.array(z.object({ speaker: z.string(), text: z.string() })).min(1).max(80),
keyPhrases: z.array(z.object({ phrase: z.string(), meaning: z.string() })).max(10),
questions: z.array(z.object({
stem: z.string(), options: z.array(z.string()).length(4),
answerIndex: z.number().int().min(0).max(3),
explanation: z.string(), mistakeAnalysis: z.string(), topic: z.string(),
difficulty: z.enum(["基础", "中等", "挑战"]),
})).min(1).max(10),
}),
system: "你是一位听力考试命题专家。",
timeout_secs: 180,
},
);
lines = result.lines; keyPhrases = result.keyPhrases;
const [set] = await db.insert(schema.questionSets).values({
profileId: profile.id,
materialId: null, kind: "listening", category: args.category,
title: `听力 · ${args.title}`, subject: args.subcategory || "听力",
}).returning();
if (!set) throw new Error("保存听力失败，请重试。");
setId = set.id;
await db.insert(schema.questions).values(result.questions.map((q) => ({
profileId: profile.id, setId: set.id, stem: q.stem, optionsJson: JSON.stringify(q.options), answerIndex: q.answerIndex,
qtype: "choice" as const, answerText: q.options[q.answerIndex] ?? "", acceptableJson: "[]",
explanation: q.explanation, mistakeAnalysis: q.mistakeAnalysis, topic: `听力·${q.topic}`, difficulty: q.difficulty,
})));
}
const [row] = await db.insert(schema.listeningMaterials).values({
profileId: profile.id, materialId: null, setId, category: args.category, subcategory: args.subcategory,
title: args.title, scenario: "自备音频", difficulty: "中等", language: "en-US",
source: "uploaded", linesJson: JSON.stringify(lines), keyPhrasesJson: JSON.stringify(keyPhrases),
audioMime: args.audio.mimeType, audioName: args.audio.name,
}).returning();
if (!row) throw new Error("保存听力失败，请重试。");
const bytes = Uint8Array.from(atob(args.audio.dataBase64), (ch) => ch.charCodeAt(0));
const key = `listening/${row.id}/${args.audio.name.replace(/[^\w.\-]+/g, "_")}`;
if (await ctx.blobs.put(key, bytes, { contentType: args.audio.mimeType })) {
await db.update(schema.listeningMaterials).set({ audioBlobKey: key }).where(eq(schema.listeningMaterials.id, row.id));
}
ctx.invalidateQueries();
return { listeningId: row.id, hasQuestions: setId !== null };
},
}),

listListening: defineAction({
description: "Lists saved listening practices with question counts and latest scores.",
request: z.object({}),
response: z.object({
items: z.array(z.object({
id: z.number(), title: z.string(), category: z.string(), subcategory: z.string(), scenario: z.string(),
difficulty: z.string(), source: z.string(), hasAudioFile: z.boolean(), questionCount: z.number(),
answeredCount: z.number(), correctCount: z.number(), createdAt: z.string(),
})),
}),
async handler(ctx) {
const profile = await activeProfile(ctx);
if (!profile) return { items: [] };
const db = ctx.db<typeof schema>();
const [rows, questions, attempts] = await Promise.all([
db.select().from(schema.listeningMaterials).where(eq(schema.listeningMaterials.profileId, profile.id)).orderBy(desc(schema.listeningMaterials.id)).limit(40),
db.select().from(schema.questions).where(eq(schema.questions.profileId, profile.id)),
db.select().from(schema.attempts).where(eq(schema.attempts.profileId, profile.id)).orderBy(desc(schema.attempts.id)),
]);
return {
items: rows.map((r) => {
const qs = r.setId ? questions.filter((q) => q.setId === r.setId) : [];
const lastByQ = new Map<number, number>();
for (const a of attempts.filter((x) => x.setId === r.setId)) if (!lastByQ.has(a.questionId)) lastByQ.set(a.questionId, a.correct);
return {
id: r.id, title: r.title, category: r.category, subcategory: r.subcategory, scenario: r.scenario,
difficulty: r.difficulty, source: r.source, hasAudioFile: !!r.audioBlobKey, questionCount: qs.length,
answeredCount: lastByQ.size, correctCount: [...lastByQ.values()].filter(Boolean).length,
createdAt: r.createdAt.toISOString(),
};
}),
};
},
}),

getListening: defineAction({
description: "Returns one listening practice for playback and answering; the transcript lines are included for speech synthesis but the UI keeps them hidden until submission.",
request: z.object({ id: z.number().int() }),
response: z.object({
id: z.number(), title: z.string(), category: z.string(), subcategory: z.string(), scenario: z.string(),
difficulty: z.string(), language: z.string(), source: z.string(),
audioUrl: z.string().nullable(), audioName: z.string().nullable(),
lines: z.array(z.object({ speaker: z.string(), text: z.string() })),
questions: z.array(z.object({ id: z.number(), stem: z.string(), options: z.array(z.string()), topic: z.string(), difficulty: z.string() })),
}),
async handler(ctx, args) {
const profile = await activeProfile(ctx);
const db = ctx.db<typeof schema>();
const [r] = await db.select().from(schema.listeningMaterials).where(eq(schema.listeningMaterials.id, args.id));
if (!r || !profile || r.profileId !== profile.id) throw new Error("找不到这段听力，可能已被删除，或不属于当前档案。");
const qs = r.setId
? await db.select().from(schema.questions).where(eq(schema.questions.setId, r.setId)).orderBy(asc(schema.questions.id))
: [];
return {
id: r.id, title: r.title, category: r.category, subcategory: r.subcategory, scenario: r.scenario,
difficulty: r.difficulty, language: r.language, source: r.source,
audioUrl: r.audioBlobKey ? await ctx.blobs.getUrl(r.audioBlobKey).catch(() => null) : null,
audioName: r.audioName,
lines: parseJson(r.linesJson, [] as { speaker: string; text: string }[]),
questions: qs.map((q) => ({ id: q.id, stem: q.stem, options: parseJson<string[]>(q.optionsJson, []), topic: q.topic, difficulty: q.difficulty })),
};
},
}),

submitListening: defineAction({
description: "Grades a listening submission, records attempts (feeding mistakes/weak topics/progress) and reveals transcript, key phrases and per-question explanations.",
request: z.object({
listeningId: z.number().int(),
answers: z.array(z.object({ questionId: z.number().int(), chosenIndex: z.number().int().min(-1).max(3) })).max(20),
durationSec: z.number().int().min(0).max(7200).default(0),
}),
response: z.object({
score: z.number(), total: z.number(),
results: z.array(z.object({
questionId: z.number(), stem: z.string(), options: z.array(z.string()),
chosenIndex: z.number(), answerIndex: z.number(), correct: z.boolean(),
explanation: z.string(), mistakeAnalysis: z.string(), topic: z.string(),
})),
lines: z.array(z.object({ speaker: z.string(), text: z.string() })),
keyPhrases: z.array(z.object({ phrase: z.string(), meaning: z.string() })),
}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const [r] = await db.select().from(schema.listeningMaterials).where(eq(schema.listeningMaterials.id, args.listeningId));
if (!r || r.profileId !== profile.id) throw new Error("找不到这段听力，或它不属于当前档案。");
const qs = r.setId
? await db.select().from(schema.questions).where(eq(schema.questions.setId, r.setId)).orderBy(asc(schema.questions.id))
: [];
const chosen = new Map(args.answers.map((a) => [a.questionId, a.chosenIndex]));
const results = qs.map((q) => {
const chosenIndex = chosen.get(q.id) ?? -1;
return {
questionId: q.id, stem: q.stem, options: parseJson<string[]>(q.optionsJson, []),
chosenIndex, answerIndex: q.answerIndex, correct: chosenIndex === q.answerIndex,
explanation: q.explanation, mistakeAnalysis: q.mistakeAnalysis, topic: q.topic,
};
});
if (r.setId && results.length) {
const perQ = Math.round(args.durationSec / results.length);
await db.insert(schema.attempts).values(results.map((x) => ({
profileId: profile.id, questionId: x.questionId, setId: r.setId!, chosenIndex: x.chosenIndex, chosenText: "",
correct: x.correct ? 1 : 0, durationSec: perQ,
})));
const unmaster = results.filter((x) => !x.correct).map((x) => x.questionId);
if (unmaster.length) await db.update(schema.questions).set({ mistakeMasteredAt: null }).where(inArray(schema.questions.id, unmaster));
}
ctx.invalidateQueries();
return {
score: results.filter((x) => x.correct).length, total: results.length, results,
lines: parseJson(r.linesJson, [] as { speaker: string; text: string }[]),
keyPhrases: parseJson(r.keyPhrasesJson, [] as { phrase: string; meaning: string }[]),
};
},
}),

deleteListening: defineAction({
description: "Deletes a listening practice, its questions and any uploaded audio file.",
request: z.object({ id: z.number().int() }),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const [r] = await db.select().from(schema.listeningMaterials).where(eq(schema.listeningMaterials.id, args.id));
if (!r || r.profileId !== profile.id) throw new Error("找不到这段听力，或它不属于当前档案。");
if (r?.setId) {
await db.delete(schema.attempts).where(eq(schema.attempts.setId, r.setId));
await db.delete(schema.questions).where(eq(schema.questions.setId, r.setId));
await db.delete(schema.questionSets).where(eq(schema.questionSets.id, r.setId));
}
if (r?.audioBlobKey) await ctx.blobs.delete(r.audioBlobKey).catch(() => undefined);
await db.delete(schema.listeningMaterials).where(eq(schema.listeningMaterials.id, args.id));
ctx.invalidateQueries();
return { ok: true };
},
}),

generateSpeakingPrompt: defineAction({
description: "Generates a speaking prompt for an exam template (TOEFL/IELTS/CET/AP/daily/custom), optionally bound to a material or topic, with prep/speak timings.",
request: z.object({
materialId: z.number().int().nullable().default(null),
category: categoryEnum.default("ielts"),
template: z.string().trim().min(1).max(60),
topic: z.string().trim().max(80).default(""),
}),
response: z.object({
prompt: z.string(), cuePoints: z.array(z.string()), prepSec: z.number(), speakSec: z.number(), tips: z.string(),
}),
async handler(ctx, args) {
const profile = await activeProfile(ctx);
const db = ctx.db<typeof schema>();
let material: MaterialRow | undefined;
if (args.materialId && profile) {
  [material] = await db.select().from(schema.materials).where(eq(schema.materials.id, args.materialId));
  if (material && material.profileId !== profile.id) material = undefined;
}
const cat = material?.category ?? args.category;
const result = await aiComplete(ctx, 
`${categoryContext({ category: cat, subcategory: material?.subcategory ?? "", targetScore: material?.targetScore ?? "", subject: material?.subject ?? "" })}\n请生成一道口语练习题，模板：${args.template}${args.topic ? `，主题：${args.topic}` : ""}。${material ? `围绕学生资料《${material.title}》的内容出题，内容节选：\n${clip(material.sourceText, 4000)}\n` : ""}要求：prompt 为题目原文（英语考试用英文题目，中文类考试用中文）；cuePoints 为答题要点提示（如 IELTS Part 2 的 You should say 要点，3-5 条，没有则给结构提示）；prepSec 与 speakSec 按该考试真实计时（如 TOEFL 独立口语准备 15 秒、答题 45 秒；IELTS Part 2 准备 60 秒、答题 120 秒；日常口语准备 30 秒、答题 90 秒）；tips 用中文给一句答题策略。`,
{
schema: z.object({
prompt: z.string(), cuePoints: z.array(z.string()).max(6),
prepSec: z.number().int().min(0).max(300), speakSec: z.number().int().min(15).max(600), tips: z.string(),
}),
system: "你是一位口语考试命题专家，熟悉 TOEFL、IELTS、CET 口语与 AP 语言类考试的口语形式与计时。",
timeout_secs: 120,
},
);
return result;
},
}),

evaluateSpeaking: defineAction({
description: "Evaluates a speaking attempt from its transcript (browser speech recognition or manual) plus duration, saves history and optionally the recording, and returns structured AI feedback with an estimated score.",
request: z.object({
materialId: z.number().int().nullable().default(null),
category: categoryEnum.default("ielts"),
template: z.string().trim().min(1).max(60),
prompt: z.string().trim().min(1, "缺少口语题目").max(2000),
cuePoints: z.string().max(1000).default(""),
transcript: z.string().trim().min(10, "转写文字太短，无法评分。请确认录音清晰，或手动补全转写。").max(8000),
transcriptSource: z.enum(["recognition", "manual"]).default("manual"),
durationSec: z.number().int().min(0).max(3600).default(0),
saveAudio: z.boolean().default(true),
audio: z.object({
dataBase64: z.string().max(36_000_000),
mimeType: z.string().max(100),
name: z.string().max(200),
}).nullable().default(null),
}),
response: z.object({
id: z.number(), wpm: z.number(), fillerCount: z.number(), scoreLabel: z.string(),
feedback: z.object({
taskCompletion: z.string(), fluency: z.string(), grammar: z.string(), vocabulary: z.string(),
coherence: z.string(), pronunciationNote: z.string(),
corrections: z.array(z.object({ original: z.string(), corrected: z.string(), note: z.string() })),
upgrades: z.array(z.string()), modelAnswer: z.string(), nextDrill: z.string(),
}),
}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const words = args.transcript.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
const chars = args.transcript.replace(/\s/g, "").length;
const units = words >= 10 ? words : chars;
const wpm = args.durationSec > 0 ? Math.round((units / args.durationSec) * 60) : 0;
const fillerCount = (args.transcript.toLowerCase().match(/\b(um+|uh+|er+|like|you know|i mean|actually|basically)\b/g) ?? []).length
+ (args.transcript.match(/嗯+|呃+|那个|就是说/g) ?? []).length;
const repeats = (args.transcript.toLowerCase().match(/\b(\w+)\s+\1\b/g) ?? []).length;
let material: MaterialRow | undefined;
if (args.materialId) {
  [material] = await db.select().from(schema.materials).where(eq(schema.materials.id, args.materialId));
  if (material && material.profileId !== profile.id) throw new Error("这份资料不属于当前档案。");
}
const cat = material?.category ?? args.category;
const result = await aiComplete(ctx, 
`${categoryContext({ category: cat, subcategory: material?.subcategory ?? "", targetScore: material?.targetScore ?? "", subject: material?.subject ?? "" })}\n口语模板：${args.template}\n题目：${args.prompt}${args.cuePoints ? `\n答题要点：${args.cuePoints}` : ""}\n学生作答转写（${args.transcriptSource === "recognition" ? "浏览器语音识别" : "学生手动输入"}，可能有识别误差，不要把明显的识别错字当作学生的语法错误）：\n${args.transcript}\n\n录音时长 ${args.durationSec} 秒，语速约 ${wpm} ${words >= 10 ? "词/分钟 (WPM)" : "字/分钟"}，填充词约 ${fillerCount} 个，重复词约 ${repeats} 处。\n请按该考试的口语评分标准给出反馈（中文讲解，例句保留原文语言）：scoreLabel 为预估分数（如「预估 Band 6.5」「预估 22/30」「预估良好」）并注明是基于转写的估计；taskCompletion 任务完成度、fluency 流利度（结合语速/填充词/重复）、grammar 语法、vocabulary 词汇、coherence 结构与连贯性，各 1-3 句具体点评；pronunciationNote 必须明确说明：当前无法直接分析音频发音，发音可懂度只能根据转写完整度与语速粗略估计，并给出可执行的发音练习建议，不要假装听到了具体发音错误；corrections 逐句纠正 3-6 处（original 原句、corrected 改后、note 原因）；upgrades 给 3-5 个升级表达；modelAnswer 给一份示范回答（长度符合答题时长）；nextDrill 给下一次专项练习建议。`,
{
schema: z.object({
scoreLabel: z.string(),
taskCompletion: z.string(), fluency: z.string(), grammar: z.string(), vocabulary: z.string(),
coherence: z.string(), pronunciationNote: z.string(),
corrections: z.array(z.object({ original: z.string(), corrected: z.string(), note: z.string() })).max(8),
upgrades: z.array(z.string()).max(6), modelAnswer: z.string(), nextDrill: z.string(),
}),
system: "你是一位口语考官与教练，反馈具体、公正、可执行。",
timeout_secs: 180,
},
);
const { scoreLabel, ...feedback } = result;
const [row] = await db.insert(schema.speakingAttempts).values({
profileId: profile.id, materialId: material?.id ?? null, category: cat, template: args.template, prompt: args.prompt,
cuePoints: args.cuePoints, transcript: args.transcript, transcriptSource: args.transcriptSource,
durationSec: args.durationSec, wpm, fillerCount, scoreLabel, feedbackJson: JSON.stringify(feedback),
audioMime: args.saveAudio && args.audio ? args.audio.mimeType : null,
}).returning();
if (!row) throw new Error("保存口语记录失败，请重试。");
if (args.saveAudio && args.audio) {
const bytes = Uint8Array.from(atob(args.audio.dataBase64), (ch) => ch.charCodeAt(0));
const key = `speaking/${row.id}/${args.audio.name.replace(/[^\w.\-]+/g, "_")}`;
if (await ctx.blobs.put(key, bytes, { contentType: args.audio.mimeType })) {
await db.update(schema.speakingAttempts).set({ audioBlobKey: key }).where(eq(schema.speakingAttempts.id, row.id));
}
}
ctx.invalidateQueries();
return { id: row.id, wpm, fillerCount, scoreLabel, feedback };
},
}),

listSpeaking: defineAction({
description: "Lists speaking attempt history with transcripts, scores, feedback and recording playback URLs.",
request: z.object({}),
response: z.object({
items: z.array(z.object({
id: z.number(), category: z.string(), template: z.string(), prompt: z.string(), transcript: z.string(),
transcriptSource: z.string(), durationSec: z.number(), wpm: z.number(), fillerCount: z.number(),
scoreLabel: z.string(), audioUrl: z.string().nullable(), createdAt: z.string(),
feedback: z.object({
taskCompletion: z.string(), fluency: z.string(), grammar: z.string(), vocabulary: z.string(),
coherence: z.string(), pronunciationNote: z.string(),
corrections: z.array(z.object({ original: z.string(), corrected: z.string(), note: z.string() })),
upgrades: z.array(z.string()), modelAnswer: z.string(), nextDrill: z.string(),
}),
})),
}),
async handler(ctx) {
const profile = await activeProfile(ctx);
if (!profile) return { items: [] };
const db = ctx.db<typeof schema>();
const rows = await db.select().from(schema.speakingAttempts).where(eq(schema.speakingAttempts.profileId, profile.id)).orderBy(desc(schema.speakingAttempts.id)).limit(30);
const empty = { taskCompletion: "", fluency: "", grammar: "", vocabulary: "", coherence: "", pronunciationNote: "", corrections: [], upgrades: [], modelAnswer: "", nextDrill: "" };
return {
items: await Promise.all(rows.map(async (r) => ({
id: r.id, category: r.category, template: r.template, prompt: r.prompt, transcript: r.transcript,
transcriptSource: r.transcriptSource, durationSec: r.durationSec, wpm: r.wpm, fillerCount: r.fillerCount,
scoreLabel: r.scoreLabel,
audioUrl: r.audioBlobKey ? await ctx.blobs.getUrl(r.audioBlobKey).catch(() => null) : null,
createdAt: r.createdAt.toISOString(),
feedback: { ...empty, ...parseJson(r.feedbackJson, empty) },
}))),
};
},
}),

deleteSpeaking: defineAction({
description: "Deletes a speaking attempt and its saved recording.",
request: z.object({ id: z.number().int() }),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const [r] = await db.select().from(schema.speakingAttempts).where(eq(schema.speakingAttempts.id, args.id));
if (!r || r.profileId !== profile.id) throw new Error("找不到这条口语记录，或它不属于当前档案。");
if (r?.audioBlobKey) await ctx.blobs.delete(r.audioBlobKey).catch(() => undefined);
await db.delete(schema.speakingAttempts).where(eq(schema.speakingAttempts.id, args.id));
ctx.invalidateQueries();
return { ok: true };
},
}),

generateWritingPrompt: defineAction({
description: "Generates a writing prompt for an exam template (IELTS/TOEFL/CET/高考/考研/AP/IB/GRE/school/custom), optionally bound to a material or topic, with source material when the task needs it, outline hints and evidence ideas.",
request: z.object({
materialId: z.number().int().nullable().default(null),
category: categoryEnum.default("ielts"),
template: z.string().trim().min(1).max(60),
topic: z.string().trim().max(120).default(""),
}),
response: z.object({
prompt: z.string(), sourceMaterial: z.string(), outlineHints: z.array(z.string()),
evidenceHints: z.array(z.string()), tips: z.string(),
}),
async handler(ctx, args) {
const profile = await activeProfile(ctx);
const db = ctx.db<typeof schema>();
let material: MaterialRow | undefined;
if (args.materialId && profile) {
  [material] = await db.select().from(schema.materials).where(eq(schema.materials.id, args.materialId));
  if (material && material.profileId !== profile.id) material = undefined;
}
const tpl = WRITING_TEMPLATES[args.template] ?? WRITING_TEMPLATES.custom!;
const cat = material?.category ?? args.category;
const needsSource = ["toefl_integrated", "toefl_academic_discussion", "ap_lang_synthesis", "ap_lang_rhetorical", "ap_history_dbq", "gaokao_continuation", "cet4_translation", "cet6_translation", "ielts_task1_academic", "kaoyan1_big", "kaoyan2_big"].includes(args.template);
const result = await aiComplete(ctx, 
`${categoryContext({ category: cat, subcategory: material?.subcategory ?? "", targetScore: material?.targetScore ?? "", subject: material?.subject ?? "" })}
请生成一道写作题，模板：${tpl.label}。任务说明：${tpl.taskNote} 建议时间 ${tpl.minutes} 分钟，字数 ${tpl.wordsLabel}。${args.topic ? `主题/方向：${args.topic}。` : ""}${material ? `围绕学生资料《${material.title}》出题，可把资料内容作为论据或材料来源，内容节选：\n${clip(material.sourceText, 5000)}\n` : ""}
要求：prompt 为题目原文（英语考试用英文题目并保留真实考试的指令句；翻译题的 prompt 只写指令，中文原文放 sourceMaterial；高考读后续写的 prompt 写指令，故事原文与两段段首句放 sourceMaterial；图表题在 sourceMaterial 中用文字/表格形式给出完整数据）。sourceMaterial：${needsSource ? "给出该题型必需的配套材料（阅读短文+讲座要点转述/教授与同学发言/来源材料摘要/史料摘要/图表数据/中文原文/故事原文），内容要足够支撑作答，长度适中" : "没有配套材料时返回空字符串"}。outlineHints 给 3-5 条提纲提示（中文）；evidenceHints 给 3-5 个可用论据/例子方向（中文，注明例子类型）；tips 用中文给一句审题与时间分配策略。题目难度与话题贴近真实考试，不要出已经烂大街的原题照抄。`,
{
schema: z.object({
prompt: z.string(), sourceMaterial: z.string(),
outlineHints: z.array(z.string()).max(6), evidenceHints: z.array(z.string()).max(6), tips: z.string(),
}),
system: "你是一位写作考试命题专家，熟悉 IELTS、TOEFL、CET、高考、考研、AP、IB、GRE 等写作任务的真实形式。",
timeout_secs: 180,
},
);
return result;
},
}),

extractWritingText: defineAction({
description: "Extracts editable text from an uploaded essay photo (AI vision OCR), PDF (text layer) or text file so the student can review and correct it before grading.",
request: z.object({
file: z.object({
dataBase64: z.string().max(36_000_000),
mimeType: z.string().max(100),
name: z.string().max(200),
}),
}),
response: z.object({ text: z.string(), kind: z.string() }),
async handler(ctx, args) {
const file = args.file;
if (file.mimeType === "image/jpeg" || file.mimeType === "image/png") {
const text = (await aiComplete(ctx, 
"请把这张作文照片中的全部文字准确转录出来：保留原有分段与标点，英文保持原拼写（不要纠正学生的错误，批改需要看到原文）；看不清的字词用 [无法辨认] 标记；只输出转录内容，不要添加解释或批改。",
{ schema: z.string(), images: [{ dataBase64: file.dataBase64, mimeType: file.mimeType, filename: file.name }], timeout_secs: 180 },
)).trim();
if (text.length < 10) throw new Error("没有从照片中识别到足够的文字。请换一张更清晰、光线均匀的照片，或直接粘贴作文文字。");
return { text, kind: "photo" };
}
if (file.mimeType === "application/pdf") {
let text = "";
try {
const bytes = Uint8Array.from(atob(file.dataBase64), (ch) => ch.charCodeAt(0));
const pdf = await getDocumentProxy(bytes);
const extracted = await extractText(pdf, { mergePages: true });
text = (Array.isArray(extracted.text) ? extracted.text.join("\n") : extracted.text).trim();
} catch { /* handled below */ }
if (text.length < 10) throw new Error("这份 PDF 没有可提取的文字（可能是扫描件）。请把页面拍照上传，或粘贴作文文字。");
return { text: text.slice(0, 30000), kind: "pdf" };
}
throw new Error("暂不支持这种文件。请上传作文照片（JPG/PNG）、PDF 或文本文件。");
},
}),

saveWritingDraft: defineAction({
description: "Autosaves a writing draft (prompt, essay, outline, template, mode) so multiple drafts can be resumed later.",
request: z.object({
id: z.number().int().nullable().default(null),
materialId: z.number().int().nullable().default(null),
category: categoryEnum.default("ielts"),
template: z.string().trim().min(1).max(60),
prompt: z.string().max(12000).default(""),
essay: z.string().max(30000).default(""),
outline: z.string().max(4000).default(""),
mode: z.enum(["exam", "practice"]).default("practice"),
targetScore: z.string().trim().max(40).default(""),
parentAttemptId: z.number().int().nullable().default(null),
}),
response: z.object({ id: z.number(), updatedAt: z.string() }),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const now = new Date();
const values = {
profileId: profile.id,
materialId: args.materialId, category: args.category, template: args.template, prompt: args.prompt,
essay: args.essay, outline: args.outline, mode: args.mode, targetScore: args.targetScore,
parentAttemptId: args.parentAttemptId, updatedAt: now,
};
if (args.id) {
const [existing] = await db.select().from(schema.writingDrafts).where(eq(schema.writingDrafts.id, args.id));
if (existing && existing.profileId === profile.id) {
await db.update(schema.writingDrafts).set(values).where(eq(schema.writingDrafts.id, args.id));
return { id: args.id, updatedAt: now.toISOString() };
}
}
const [row] = await db.insert(schema.writingDrafts).values(values).returning();
if (!row) throw new Error("保存草稿失败，请重试。");
return { id: row.id, updatedAt: now.toISOString() };
},
}),

deleteWritingDraft: defineAction({
description: "Deletes a saved writing draft.",
request: z.object({ id: z.number().int() }),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
await db.delete(schema.writingDrafts).where(and(eq(schema.writingDrafts.id, args.id), eq(schema.writingDrafts.profileId, profile.id)));
ctx.invalidateQueries();
return { ok: true };
},
}),

gradeWriting: defineAction({
description: "Grades a writing submission against the real rubric of its exam template (IELTS Band dimensions, TOEFL 0-5, CET/高考/考研档次, AP 0-6/0-7 rubric, etc.) and returns score estimate with range, dimension scores, sentence-level annotations with bilingual explanations, structure map, vocabulary upgrades, a voice-preserving revision, a target-level model essay, micro drills and error tags. Saves the attempt (and its parent draft version) to history.",
request: z.object({
draftId: z.number().int().nullable().default(null),
parentAttemptId: z.number().int().nullable().default(null),
materialId: z.number().int().nullable().default(null),
category: categoryEnum.default("ielts"),
template: z.string().trim().min(1).max(60),
prompt: z.string().trim().min(1, "请先填写或生成写作题目").max(12000),
essay: z.string().trim().min(40, "作文太短，无法批改。请至少写满几句话（约 40 字以上）再提交。").max(30000),
outline: z.string().max(4000).default(""),
mode: z.enum(["exam", "practice"]).default("practice"),
durationSec: z.number().int().min(0).max(14400).default(0),
targetScore: z.string().trim().max(40).default(""),
customRubric: z.string().trim().max(3000).default(""),
}),
response: z.object({
id: z.number(), wordCount: z.number(), errorCount: z.number(),
feedback: writingFeedbackSchema,
}),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const tpl = WRITING_TEMPLATES[args.template] ?? WRITING_TEMPLATES.custom!;
let material: MaterialRow | undefined;
if (args.materialId) {
  [material] = await db.select().from(schema.materials).where(eq(schema.materials.id, args.materialId));
  if (material && material.profileId !== profile.id) throw new Error("这份资料不属于当前档案。");
}
const cat = material?.category ?? args.category;
const wordCount = countWords(args.essay);
const paragraphs = args.essay.split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean).length;
let parent: typeof schema.writingAttempts.$inferSelect | undefined;
if (args.parentAttemptId) {
  [parent] = await db.select().from(schema.writingAttempts).where(eq(schema.writingAttempts.id, args.parentAttemptId));
  if (parent && parent.profileId !== profile.id) parent = undefined;
}
const result = await aiComplete(ctx, 
`${categoryContext({ category: cat, subcategory: material?.subcategory ?? "", targetScore: args.targetScore || material?.targetScore || "", subject: material?.subject ?? "" })}
写作模板：${tpl.label}。任务说明：${tpl.taskNote} 建议时间 ${tpl.minutes} 分钟，字数要求 ${tpl.wordsLabel}。
评分标准：${tpl.rubric}${args.customRubric ? `\n学生提供的自定义 rubric（优先按此逐项给分）：\n${args.customRubric}` : ""}
${args.targetScore ? `学生目标分数：${args.targetScore}。` : ""}作答模式：${args.mode === "exam" ? "限时考试" : "不限时练习"}${args.durationSec ? `，实际用时约 ${Math.round(args.durationSec / 60)} 分钟` : ""}。实际字数约 ${wordCount}（英文按词、中文按字），共 ${paragraphs} 段。${wordCount < tpl.minWords ? `注意：字数低于要求下限 ${tpl.minWords}，须在相应维度扣分并明确指出。` : ""}
${material ? `绑定资料《${material.title}》节选（检查论据使用是否准确，不要要求学生必须引用）：\n${clip(material.sourceText, 4000)}\n` : ""}${args.outline.trim() ? `学生提纲：\n${args.outline}\n` : ""}
题目：
${clip(args.prompt, 8000)}

学生作文：
${clip(args.essay, 16000)}
${parent ? `\n这是学生的第二稿。上一稿预估 ${parent.scoreLabel}，${parent.wordCount} 词/字，批注问题 ${parent.errorCount} 处。在 summary 中简要对比两稿的进步与仍存在的问题。` : ""}

请严格按上述评分标准批改（中文讲解为主，例句保留原文语言）。分数是 AI 预估：scoreLabel 写预估分（如「Band 6.5」「12/15 · 四档」「4/6」），scoreRange 写合理区间（如「Band 6.0-6.5」），scoreValue/scoreMax 给数值（如 6.5/9、12/15、4/6）；targetGap 说明离目标分的差距与最关键的补分点（没设目标则说明离上一档/等级差什么）。dimensions 必须使用这些维度名：${tpl.dimensions.join("、")}，每项给 scoreLabel、scoreValue、maxValue 与具体点评 comment（引用原文证据）。
topIssues 给最优先解决的 3 个问题。annotations 逐句批注 6-14 处最重要的（覆盖语法、拼写标点、词汇搭配、句式、衔接、论点证据、审题；没有那么多错误时给可优化点并把 severity 标低）：original 必须逐字引用学生原句（或原句片段），issueType 用简短中文（如「主谓一致」「冠词误用」「搭配不当」「衔接生硬」「论据不足」），severity 高/中/低，corrected 给修改后整句，explanationZh 中文解释为什么错、怎么改，explanationEn 同内容的英文解释，alternative 给更自然/更高级的替代表达（没有则空字符串）。不要编造学生没写过的句子。
structure：thesis 引用或概括学生论点（没有明确论点要指出），thesisComment 点评；paragraphs 逐段给 role（引言/主体段1/结论等）、topicSentence（引用该段主题句或概括）、comment（该段功能完成情况）、logicGap（逻辑缺口，没有则写「无明显缺口」）；argumentChain 概括论证链；overallComment 结构总评。
vocab：repeated 列重复/基础词及替换建议；upgrades 给 4-8 个把学生原表达升级的例子（original 原表达、better 升级表达、note 用法说明）；collocations 给可直接套用的搭配；sentenceVariety 点评句式多样性。
revisedVersion：保留学生原意、观点、例子与声音的修订版全文（只改错误与不自然之处，长度接近原文，不要换成另一篇文章）。modelEssay：达到${args.targetScore ? `目标分 ${args.targetScore}` : "高分档"}的范文全文（可比原文完整，但字数符合该考试要求）；modelNotes 解释范文为什么能得分（对应评分维度举例），不要只给范文不解释。outlineSuggestion 给重写提纲；evidenceIdeas 给可用论据；connectors 给适合本文的连接词及用法。
microDrills 给 4-6 道针对本文高频错误的微练习（type 如改错/句型转换/搭配填空/段落重写/翻译，instruction 中文说明，question 题目，answer 参考答案，explanation 讲解）。
errorTags 从这个固定列表中选并统计出现次数：${WRITING_ERROR_TAGS.join("、")}。nextFocus 给下一次写作最该练的一件事。`,
{
schema: writingFeedbackSchema,
system: "你是一位严格公正的写作考官与教练，熟悉各考试官方评分标准；分数为预估并给出区间，批注具体到原句，反馈可执行。",
timeout_secs: 280,
},
);
const dims = result.dimensions;
const ratio = dims.length
? Math.max(0, Math.min(1, dims.reduce((n, d) => n + Math.max(0, Math.min(1, d.scoreValue / d.maxValue)), 0) / dims.length))
: Math.max(0, Math.min(1, result.scoreValue / result.scoreMax));
const feedback: WritingFeedback = {
...result,
errorTags: result.errorTags.map((e) => ({ tag: WRITING_ERROR_TAGS.includes(e.tag) ? e.tag : "其他", count: e.count })),
};
const [row] = await db.insert(schema.writingAttempts).values({
profileId: profile.id, materialId: material?.id ?? null, parentId: parent?.id ?? null, category: cat,
template: args.template, templateLabel: tpl.label, prompt: args.prompt, essay: args.essay,
outline: args.outline, mode: args.mode, targetScore: args.targetScore,
wordCount, durationSec: args.durationSec, scoreLabel: result.scoreLabel,
scoreValue: result.scoreValue, scoreRatio: ratio, errorCount: result.annotations.length,
feedbackJson: JSON.stringify(feedback),
}).returning();
if (!row) throw new Error("保存批改结果失败，请重试。");
if (args.draftId) await db.delete(schema.writingDrafts).where(and(eq(schema.writingDrafts.id, args.draftId), eq(schema.writingDrafts.profileId, profile.id)));
ctx.invalidateQueries();
return { id: row.id, wordCount, errorCount: result.annotations.length, feedback };
},
}),

listWriting: defineAction({
description: "Lists writing drafts and graded attempts (with full feedback) for the Writing Studio history and version comparison.",
request: z.object({}),
response: z.object({
drafts: z.array(z.object({
id: z.number(), materialId: z.number().nullable(), category: z.string(), template: z.string(),
prompt: z.string(), essay: z.string(), outline: z.string(), mode: z.string(), targetScore: z.string(),
parentAttemptId: z.number().nullable(), updatedAt: z.string(),
})),
attempts: z.array(z.object({
id: z.number(), materialId: z.number().nullable(), parentId: z.number().nullable(), category: z.string(),
template: z.string(), templateLabel: z.string(), prompt: z.string(), essay: z.string(), outline: z.string(),
mode: z.string(), targetScore: z.string(), wordCount: z.number(), durationSec: z.number(),
scoreLabel: z.string(), scoreRatio: z.number().nullable(), errorCount: z.number(), createdAt: z.string(),
feedback: writingFeedbackSchema,
})),
}),
async handler(ctx) {
const profile = await activeProfile(ctx);
if (!profile) return { drafts: [], attempts: [] };
const db = ctx.db<typeof schema>();
const [draftRows, attemptRows] = await Promise.all([
db.select().from(schema.writingDrafts).where(eq(schema.writingDrafts.profileId, profile.id)).orderBy(desc(schema.writingDrafts.id)).limit(20),
db.select().from(schema.writingAttempts).where(eq(schema.writingAttempts.profileId, profile.id)).orderBy(desc(schema.writingAttempts.id)).limit(40),
]);
return {
drafts: draftRows.map((d) => ({
id: d.id, materialId: d.materialId, category: d.category, template: d.template, prompt: d.prompt,
essay: d.essay, outline: d.outline, mode: d.mode, targetScore: d.targetScore,
parentAttemptId: d.parentAttemptId, updatedAt: d.updatedAt.toISOString(),
})),
attempts: attemptRows.map((w) => ({
id: w.id, materialId: w.materialId, parentId: w.parentId, category: w.category, template: w.template,
templateLabel: w.templateLabel, prompt: w.prompt, essay: w.essay, outline: w.outline, mode: w.mode,
targetScore: w.targetScore, wordCount: w.wordCount, durationSec: w.durationSec, scoreLabel: w.scoreLabel,
scoreRatio: w.scoreRatio, errorCount: w.errorCount, createdAt: w.createdAt.toISOString(),
feedback: { ...EMPTY_WRITING_FEEDBACK, ...parseJson(w.feedbackJson, EMPTY_WRITING_FEEDBACK) },
})),
};
},
}),

deleteWritingAttempt: defineAction({
description: "Deletes a graded writing attempt from history.",
request: z.object({ id: z.number().int() }),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
await db.delete(schema.writingAttempts).where(and(eq(schema.writingAttempts.id, args.id), eq(schema.writingAttempts.profileId, profile.id)));
ctx.invalidateQueries();
return { ok: true };
},
}),

writingToFlashcards: defineAction({
description: "Adds selected high-value expressions or repeated grammar points from a writing feedback into the flashcard deck (bound material, or the auto-created 写作表达积累 material) for spaced repetition.",
request: z.object({
attemptId: z.number().int(),
cards: z.array(z.object({
front: z.string().trim().min(1).max(300),
back: z.string().trim().min(1).max(600),
topic: z.string().trim().max(60).default("写作表达"),
})).min(1).max(20),
}),
response: z.object({ added: z.number(), materialId: z.number() }),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const [attempt] = await db.select().from(schema.writingAttempts).where(eq(schema.writingAttempts.id, args.attemptId));
if (!attempt || attempt.profileId !== profile.id) throw new Error("找不到这篇批改记录，可能已被删除，或不属于当前档案。");
const materialId = await writingCardMaterialId(ctx, profile.id, attempt.materialId);
await db.insert(schema.flashcards).values(args.cards.map((c) => ({
profileId: profile.id, materialId, front: c.front, back: c.back, topic: c.topic || "写作表达",
})));
ctx.invalidateQueries();
return { added: args.cards.length, materialId };
},
}),

writingErrorDrill: defineAction({
description: "Generates a targeted practice set from the recurring error types in a writing feedback (grammar, collocation, cohesion, etc.) and returns the quiz set id; wrong answers flow into the mistake book and weak topics.",
request: z.object({ attemptId: z.number().int(), count: z.number().int().min(4).max(12).default(8) }),
response: z.object({ setId: z.number() }),
async handler(ctx, args) {
const profile = await requireProfile(ctx);
const db = ctx.db<typeof schema>();
const [attempt] = await db.select().from(schema.writingAttempts).where(eq(schema.writingAttempts.id, args.attemptId));
if (!attempt || attempt.profileId !== profile.id) throw new Error("找不到这篇批改记录，可能已被删除，或不属于当前档案。");
const fb = parseJson<WritingFeedback>(attempt.feedbackJson, EMPTY_WRITING_FEEDBACK);
const tags = (fb.errorTags ?? []).map((e) => `${e.tag}（${e.count} 次）`).join("、") || "写作语言准确性";
const examples = (fb.annotations ?? []).slice(0, 6).map((a) => `原句：${a.original}\n问题：${a.issueType}；改后：${a.corrected}`).join("\n");
const materialId = await writingCardMaterialId(ctx, profile.id, attempt.materialId);
const result = await aiComplete(ctx, 
`学生刚完成一篇「${attempt.templateLabel}」写作批改，高频错误类型：${tags}。\n批注示例：\n${examples}\n请生成 ${args.count} 道针对性专项练习，专门练这些错误类型：题型混合选择题（choice，4 个选项）、填空题（fill）和简答改错题（short，题干给出病句要求改写，answerText 给参考改法）。每题 stem 清楚，options 对 choice 给 4 项、其他题型给空数组，answerIndex 对 choice 给正确下标、其他给 -1，acceptableAnswers 给填空的可接受答案。explanation 逐步讲解，mistakeAnalysis 分析为什么容易错，topic 写对应的错误类型（如「写作·冠词」），difficulty 按基础/中等/挑战。title 写「写作纠错专项 · ${attempt.templateLabel}」。不要原样照抄学生原句出题，换新句子练同一规则。`,
{
schema: questionsSchema,
system: "你是一位写作教练，擅长把批改中的高频错误变成针对性练习。",
timeout_secs: 180,
},
);
const [set] = await db.insert(schema.questionSets).values({
profileId: profile.id, materialId, kind: "weak_focus", category: attempt.category,
title: result.title, subject: "写作纠错",
}).returning();
if (!set) throw new Error("生成专项练习失败，请重试。");
await db.insert(schema.questions).values(result.questions.map((q) => ({
profileId: profile.id, setId: set.id, stem: q.stem, optionsJson: JSON.stringify(q.options), answerIndex: q.answerIndex,
qtype: q.qtype, answerText: q.answerText, acceptableJson: JSON.stringify(q.acceptableAnswers),
explanation: q.explanation, mistakeAnalysis: q.mistakeAnalysis, topic: q.topic, difficulty: q.difficulty,
})));
ctx.invalidateQueries();
return { setId: set.id };
},
}),

logSession: defineAction({
description: "Logs a finished study session (flashcards or reading) for progress tracking.",
request: z.object({
mode: z.string().trim().min(1).max(40),
durationSec: z.number().int().min(1).max(14400),
itemsDone: z.number().int().min(0).max(500).default(0),
}),
response: z.object({ ok: z.boolean()}),
async handler(ctx, args) {
const profile = await activeProfile(ctx);
if (!profile) return { ok: false };
const db = ctx.db<typeof schema>();
const now = new Date();
await db.insert(schema.studySessions).values({
profileId: profile.id, mode: args.mode, startedAt: new Date(now.getTime() - args.durationSec * 1000), endedAt: now, itemsDone: args.itemsDone,
});
ctx.invalidateQueries();
return { ok: true};
},
}),

getAccount: defineAction({
description: "Returns the current learner profile, all profiles bound to this Space identity, guest state and Google Sign-In configuration status.",
request: z.object({}),
response: z.object({
  viewerKind: z.string(),
  isGuest: z.boolean(),
  isAdmin: z.boolean(),
  activeProfileId: z.number().nullable(),
  profiles: z.array(profileOutSchema),
  google: z.object({
    configured: z.boolean(), clientId: z.string().nullable(), canConfigure: z.boolean(),
  }),
}),
async handler(ctx) {
  const [active, mine, clientId] = await Promise.all([
    activeProfile(ctx), ownProfiles(ctx), googleClientId(ctx),
  ]);
  return {
    viewerKind: viewerKind(ctx),
    isGuest: !active,
    isAdmin: isAdminProfile(ctx, active),
    activeProfileId: active?.id ?? null,
    profiles: await Promise.all(mine.map((p) => profileOut(ctx, p))),
    google: {
      configured: !!clientId, clientId,
      canConfigure: ctx.viewer?.isOwner === true || !ctx.viewer,
    },
  };
},
}),

createProfile: defineAction({
description: "Creates a new learner profile (optionally PIN-protected) bound to the current Space identity and switches to it.",
request: z.object({
  name: z.string().trim().min(1, "请填写昵称").max(30),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#0e7c7b"),
  category: categoryEnum.default("school"),
  targetScore: z.string().trim().max(30).default(""),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  language: z.enum(["zh-CN", "en"]).default("zh-CN"),
  pin: z.string().regex(/^\d{4,6}$/, "PIN 须为 4-6 位数字").nullable().default(null),
}),
response: z.object({ profile: profileOutSchema }),
async handler(ctx, args) {
  if (viewerKind(ctx) === "guest") throw new Error("当前是游客模式，不能创建档案。请刷新页面后重试。");
  const mine = await ownProfiles(ctx);
  if (mine.length >= 12) throw new Error("学习者档案最多 12 个，请先删除不用的档案。");
  const db = ctx.db<typeof schema>();
  const pinSalt = args.pin ? randomHex(16) : null;
  const [row] = await db.insert(schema.profiles).values({
    ownerKey: viewerKey(ctx), name: args.name, color: args.color, category: args.category,
    targetScore: args.targetScore, examDate: args.examDate, language: args.language,
    pinSalt, pinHash: args.pin && pinSalt ? await hashPin(args.pin, pinSalt) : null,
  }).returning();
  if (!row) throw new Error("创建档案失败，请重试。");
  await setActiveProfile(ctx, row.id);
  ctx.invalidateQueries();
  return { profile: await profileOut(ctx, row) };
},
}),

updateProfile: defineAction({
description: "Edits the active learner profile (nickname, color, main exam category, target score, exam date, language, privacy preferences).",
request: z.object({
  id: z.number().int(),
  name: z.string().trim().min(1, "请填写昵称").max(30),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  category: categoryEnum,
  targetScore: z.string().trim().max(30).default(""),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  language: z.enum(["zh-CN", "en"]).default("zh-CN"),
  privacy: z.object({
    defaultSharePermission: z.enum(["view", "copy", "practice"]).default("view"),
    showProgressInGroups: z.boolean().default(false),
    allowGroupLeaderboard: z.boolean().default(false),
  }).default({ defaultSharePermission: "view", showProgressInGroups: false, allowGroupLeaderboard: false }),
}),
response: z.object({ profile: profileOutSchema }),
async handler(ctx, args) {
  const active = await requireProfile(ctx);
  if (active.id !== args.id) throw new Error("只能编辑当前档案。请先切换到该档案（有 PIN 需输入 PIN）再编辑。");
  const db = ctx.db<typeof schema>();
  const [row] = await db.update(schema.profiles).set({
    name: args.name, color: args.color, category: args.category, targetScore: args.targetScore,
    examDate: args.examDate, language: args.language, privacyJson: JSON.stringify(args.privacy),
    updatedAt: new Date(),
  }).where(eq(schema.profiles.id, args.id)).returning();
  if (!row) throw new Error("更新档案失败，请重试。");
  ctx.invalidateQueries();
  return { profile: await profileOut(ctx, row) };
},
}),

switchProfile: defineAction({
description: "Switches the active learner profile, verifying the profile PIN server-side when one is set (with lockout after repeated failures).",
request: z.object({
  id: z.number().int(),
  pin: z.string().max(6).default(""),
  password: z.string().max(128).default(""),
}),
response: z.object({ profile: profileOutSchema }),
async handler(ctx, args) {
  const db = ctx.db<typeof schema>();
  const [target] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, args.id));
  if (!target || target.ownerKey !== viewerKey(ctx)) {
    throw new Error("找不到该档案，或它不属于当前浏览器身份。");
  }
  await verifyPin(ctx, target, args.pin);
  if (target.passwordHash && !(await verifyPassword(args.password, target.passwordHash))) {
    throw new Error("这是邮箱账号档案，切换时请输入该账号的密码。");
  }
  await setActiveProfile(ctx, target.id);
  ctx.invalidateQueries();
  return { profile: await profileOut(ctx, target) };
},
}),

lockProfile: defineAction({
description: "Locks the current profile and enters guest mode; saved data stays in the profile and is not shown until switching back.",
request: z.object({}),
response: z.object({ ok: z.boolean() }),
async handler(ctx) {
  await setActiveProfile(ctx, null);
  ctx.invalidateQueries();
  return { ok: true };
},
}),

setProfilePin: defineAction({
description: "Sets, changes or removes the active profile's PIN. PINs are stored only as salted iterated hashes on the server.",
request: z.object({
  currentPin: z.string().max(6).default(""),
  newPin: z.string().regex(/^\d{4,6}$/, "PIN 须为 4-6 位数字").nullable(),
}),
response: z.object({ hasPin: z.boolean() }),
async handler(ctx, args) {
  const active = await requireProfile(ctx);
  await verifyPin(ctx, active, args.currentPin);
  const db = ctx.db<typeof schema>();
  const pinSalt = args.newPin ? randomHex(16) : null;
  await db.update(schema.profiles).set({
    pinSalt,
    pinHash: args.newPin && pinSalt ? await hashPin(args.newPin, pinSalt) : null,
    pinFailCount: 0, pinLockedUntil: null, updatedAt: new Date(),
  }).where(eq(schema.profiles.id, active.id));
  ctx.invalidateQueries();
  return { hasPin: !!args.newPin };
},
}),

deleteProfile: defineAction({
description: "Permanently deletes a learner profile and all of its data (materials, cards, sets, attempts, listening, speaking recordings, writing, tutor history, shares). Requires typing the profile name and its PIN when set.",
request: z.object({
  id: z.number().int(),
  confirmName: z.string().max(30),
  pin: z.string().max(6).default(""),
  password: z.string().max(128).default(""),
}),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
  const db = ctx.db<typeof schema>();
  const [target] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, args.id));
  if (!target || target.ownerKey !== viewerKey(ctx)) throw new Error("找不到该档案，或它不属于当前浏览器身份。");
  if (args.confirmName.trim() !== target.name) throw new Error("确认昵称不一致，已取消删除。");
  await verifyPin(ctx, target, args.pin);
  if (target.passwordHash && !(await verifyPassword(args.password, target.passwordHash))) {
    throw new Error("这是邮箱账号档案，删除时请输入该账号的密码。");
  }
  const active = await activeProfile(ctx);
  await deleteProfileData(ctx, target.id);
  if (active?.id === target.id) {
    const remaining = await ownProfiles(ctx);
    await setActiveProfile(ctx, remaining[0]?.id ?? null);
  }
  ctx.invalidateQueries();
  return { ok: true };
},
}),

mergeProfile: defineAction({
description: "Merges another of your profiles (e.g. the default or guest-era profile) into the active profile, moving all data, then removes the source profile.",
request: z.object({
  sourceId: z.number().int(),
  pin: z.string().max(6).default(""),
  password: z.string().max(128).default(""),
}),
response: z.object({ ok: z.boolean(), message: z.string() }),
async handler(ctx, args) {
  const active = await requireProfile(ctx);
  if (args.sourceId === active.id) throw new Error("不能把档案合并到它自己。");
  const db = ctx.db<typeof schema>();
  const [source] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, args.sourceId));
  if (!source || source.ownerKey !== viewerKey(ctx)) throw new Error("找不到要合并的档案，或它不属于当前浏览器身份。");
  await verifyPin(ctx, source, args.pin);
  if (source.passwordHash && !(await verifyPassword(args.password, source.passwordHash))) {
    throw new Error("这是邮箱账号档案，合并时请输入该账号的密码。");
  }
  await mergeProfileData(ctx, source.id, active.id);
  ctx.invalidateQueries();
  return { ok: true, message: `已把「${source.name}」的全部数据合并到「${active.name}」。` };
},
}),

exportProfile: defineAction({
description: "Exports the active profile's data as JSON or a readable text report for download. Audio files themselves are not embedded; transcripts and feedback are included.",
request: z.object({ format: z.enum(["json", "text"]).default("json") }),
response: z.object({ filename: z.string(), mime: z.string(), content: z.string() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const pid = profile.id;
  const [mats, guides, cards, sets, questions, attempts, listening, speaking, writing, drafts, tutor] = await Promise.all([
    db.select().from(schema.materials).where(eq(schema.materials.profileId, pid)),
    db.select().from(schema.guides).where(eq(schema.guides.profileId, pid)),
    db.select().from(schema.flashcards).where(eq(schema.flashcards.profileId, pid)),
    db.select().from(schema.questionSets).where(eq(schema.questionSets.profileId, pid)),
    db.select().from(schema.questions).where(eq(schema.questions.profileId, pid)),
    db.select().from(schema.attempts).where(eq(schema.attempts.profileId, pid)),
    db.select().from(schema.listeningMaterials).where(eq(schema.listeningMaterials.profileId, pid)),
    db.select().from(schema.speakingAttempts).where(eq(schema.speakingAttempts.profileId, pid)),
    db.select().from(schema.writingAttempts).where(eq(schema.writingAttempts.profileId, pid)),
    db.select().from(schema.writingDrafts).where(eq(schema.writingDrafts.profileId, pid)),
    db.select().from(schema.tutorMessages).where(eq(schema.tutorMessages.profileId, pid)),
  ]);
  const stats = await profileStats(ctx, pid);
  const stamp = new Date().toISOString().slice(0, 10);
  if (args.format === "json") {
    const data = {
      exportedAt: new Date().toISOString(),
      profile: {
        name: profile.name, category: profile.category, targetScore: profile.targetScore,
        examDate: profile.examDate, language: profile.language,
        googleEmail: profile.googleEmail,
      },
      stats,
      materials: mats.map((m) => ({
        id: m.id, title: m.title, category: m.category, subcategory: m.subcategory,
        subject: m.subject, level: m.level, sourceText: m.sourceText, fileName: m.fileName,
        createdAt: m.createdAt.toISOString(),
      })),
      guides: guides.map((g) => ({
        materialId: g.materialId, summary: g.summary,
        sections: parseJson(g.sectionsJson, []), keyTerms: parseJson(g.keyTermsJson, []),
      })),
      flashcards: cards.map((c) => ({
        materialId: c.materialId, front: c.front, back: c.back, topic: c.topic,
        mastery: c.mastery, reviewCount: c.reviewCount,
      })),
      questionSets: sets.map((s) => ({
        id: s.id, materialId: s.materialId, kind: s.kind, category: s.category,
        title: s.title, subject: s.subject,
        questions: questions.filter((q) => q.setId === s.id).map((q) => ({
          stem: q.stem, options: parseJson(q.optionsJson, []), qtype: q.qtype,
          answer: correctAnswerText(q), explanation: q.explanation,
          mistakeAnalysis: q.mistakeAnalysis, topic: q.topic, difficulty: q.difficulty,
        })),
      })),
      attempts: attempts.map((a) => ({
        setId: a.setId, questionId: a.questionId, chosenIndex: a.chosenIndex,
        chosenText: a.chosenText, correct: a.correct === 1, answeredAt: a.answeredAt.toISOString(),
      })),
      listening: listening.map((l) => ({
        title: l.title, category: l.category, scenario: l.scenario, difficulty: l.difficulty,
        lines: parseJson(l.linesJson, []), keyPhrases: parseJson(l.keyPhrasesJson, []),
        audioFile: l.audioName,
      })),
      speaking: speaking.map((s) => ({
        category: s.category, template: s.template, prompt: s.prompt, transcript: s.transcript,
        durationSec: s.durationSec, wpm: s.wpm, scoreLabel: s.scoreLabel,
        feedback: parseJson(s.feedbackJson, {}), createdAt: s.createdAt.toISOString(),
        note: s.audioBlobKey ? "录音文件未包含在导出中" : undefined,
      })),
      writing: writing.map((w) => ({
        category: w.category, templateLabel: w.templateLabel, prompt: w.prompt, essay: w.essay,
        scoreLabel: w.scoreLabel, wordCount: w.wordCount,
        feedback: parseJson(w.feedbackJson, {}), createdAt: w.createdAt.toISOString(),
      })),
      writingDrafts: drafts.map((d) => ({
        category: d.category, template: d.template, prompt: d.prompt, essay: d.essay, outline: d.outline,
      })),
      tutorMessages: tutor.map((t) => ({ role: t.role, content: t.content, createdAt: t.createdAt.toISOString() })),
    };
    return {
      filename: `study-profile-${stamp}.json`, mime: "application/json",
      content: JSON.stringify(data, null, 2),
    };
  }
  const lines = [
    `学习档案导出 · ${profile.name}`,
    `主要考试：${CATEGORY_LABEL[profile.category] ?? profile.category}${profile.targetScore ? `｜目标 ${profile.targetScore}` : ""}${profile.examDate ? `｜考试日期 ${profile.examDate}` : ""}`,
    `资料 ${stats.materialCount} 份｜卡片 ${stats.cardCount} 张（已掌握 ${stats.masteredCards}）｜答题 ${stats.attemptCount} 道｜正确率 ${stats.accuracy === null ? "暂无" : `${stats.accuracy}%`}`,
    `口语 ${stats.speakingCount} 次｜写作批改 ${stats.writingCount} 篇`,
    "", "【资料】", ...mats.map((m) => `- 《${m.title}》（${m.subject}）`),
    "", "【记忆卡片】", ...cards.slice(0, 200).map((c) => `- ${c.front} → ${c.back}`),
    "", "【题集】", ...sets.map((s) => `- 《${s.title}》（${questions.filter((q) => q.setId === s.id).length} 题）`),
    "", "【写作】", ...writing.map((w) => `- ${w.templateLabel}：${w.scoreLabel}（${w.wordCount} 词/字）`),
    "", "【口语】", ...speaking.map((s) => `- ${s.template}：${s.scoreLabel}，${s.wpm} WPM`),
    "", "注：音频/录音文件未包含在文本导出中；完整数据请用 JSON 导出。",
  ];
  return { filename: `study-profile-${stamp}.txt`, mime: "text/plain", content: lines.join("\n") };
},
}),

/* ---- Sharing ---- */

createShare: defineAction({
description: "Creates a private-by-default share for a material, guide, flashcard deck, question set, listening practice, writing result or progress report. Sensitive parts (answers, transcript, essay, feedback, mistakes, progress, audio) are included only when explicitly selected. Returns a random share code shown once.",
request: z.object({
  kind: z.enum(["material", "guide", "cards", "set", "listening", "writing", "progress"]),
  refId: z.number().int().default(0),
  permission: z.enum(["view", "copy", "practice"]).default("view"),
  expiryDays: z.number().int().refine((v) => [0, 1, 7, 30].includes(v), "有效期须为 1/7/30 天或长期").default(7),
  include: z.object({
    guide: z.boolean().default(false), cards: z.boolean().default(false),
    answers: z.boolean().default(false), transcript: z.boolean().default(false),
    essay: z.boolean().default(false), feedback: z.boolean().default(false),
    mistakes: z.boolean().default(false), progress: z.boolean().default(false),
    audio: z.boolean().default(false),
  }).default({ guide: false, cards: false, answers: false, transcript: false, essay: false, feedback: false, mistakes: false, progress: false, audio: false }),
}),
response: z.object({
  shareId: z.number(), code: z.string(), title: z.string(), kindLabel: z.string(),
  permission: z.string(), expiresAt: z.string().nullable(), summaryText: z.string(),
}),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const title = await shareTargetTitle(ctx, profile.id, args.kind, args.refId);
  const include: ShareInclude = { ...args.include };
  if (args.kind === "progress") include.progress = true;
  const code = randomCode(4);
  const db = ctx.db<typeof schema>();
  const expiresAt = args.expiryDays > 0 ? new Date(Date.now() + args.expiryDays * 86400000) : null;
  const [row] = await db.insert(schema.shares).values({
    codeHash: await codeHash(code), ownerProfileId: profile.id, kind: args.kind,
    refId: args.refId, title, permission: args.permission,
    includeJson: JSON.stringify(include), expiresAt,
  }).returning();
  if (!row) throw new Error("创建分享失败，请重试。");
  const preview = await buildSharePreview(ctx, row);
  const permLabel = { view: "仅查看", copy: "查看并复制到我的档案", practice: "一起练习（复制后练习）" }[args.permission];
  const summaryText = [
    `【学习分享】${preview.kindLabel}《${title}》`,
    `来自学习者档案：${profile.name}｜权限：${permLabel}${expiresAt ? `｜有效期至 ${expiresAt.toLocaleDateString("zh-CN")}` : "｜长期有效"}`,
    `分享码：${code}`,
    "打开 AceAgain →「我的」→ 输入分享码，即可预览" + (args.permission === "view" ? "。" : "并导入到自己的档案。"),
    "注：接收者打开本站网址后输入分享码即可；分享码只在本站内有效。",
    "", ...preview.lines.slice(0, 40),
  ].join("\n");
  ctx.invalidateQueries();
  return {
    shareId: row.id, code, title, kindLabel: preview.kindLabel, permission: args.permission,
    expiresAt: expiresAt ? expiresAt.toISOString() : null, summaryText,
  };
},
}),

listShares: defineAction({
description: "Lists shares created by the active profile with status (active/expired/revoked), permission, expiry and view/import counts.",
request: z.object({}),
response: z.object({
  shares: z.array(z.object({
    id: z.number(), kind: z.string(), kindLabel: z.string(), title: z.string(),
    permission: z.string(), status: z.string(), expiresAt: z.string().nullable(),
    viewCount: z.number(), importCount: z.number(), createdAt: z.string(),
  })),
}),
async handler(ctx) {
  const profile = await activeProfile(ctx);
  if (!profile) return { shares: [] };
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.shares)
    .where(eq(schema.shares.ownerProfileId, profile.id)).orderBy(desc(schema.shares.id));
  const now = Date.now();
  return {
    shares: rows.map((r) => ({
      id: r.id, kind: r.kind, kindLabel: SHARE_KIND_LABEL[r.kind] ?? r.kind, title: r.title,
      permission: r.permission,
      status: r.revokedAt ? "revoked" : r.expiresAt && r.expiresAt.getTime() <= now ? "expired" : "active",
      expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
      viewCount: r.viewCount, importCount: r.importCount, createdAt: r.createdAt.toISOString(),
    })),
  };
},
}),

revokeShare: defineAction({
description: "Revokes a share created by the active profile; its code stops working immediately.",
request: z.object({ id: z.number().int() }),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  await db.update(schema.shares).set({ revokedAt: new Date() })
    .where(and(eq(schema.shares.id, args.id), eq(schema.shares.ownerProfileId, profile.id)));
  ctx.invalidateQueries();
  return { ok: true };
},
}),

previewShare: defineAction({
description: "Previews shared content by share code, showing source profile, permission and expiry before importing. Revoked or expired codes are rejected.",
request: z.object({ code: z.string().trim().min(4, "请输入分享码").max(40) }),
response: z.object({ preview: sharePreviewSchema }),
async handler(ctx, args) {
  const share = await loadShareByCode(ctx, args.code);
  const db = ctx.db<typeof schema>();
  await db.update(schema.shares).set({ viewCount: share.viewCount + 1 }).where(eq(schema.shares.id, share.id));
  return { preview: await buildSharePreview(ctx, share) };
},
}),

importShare: defineAction({
description: "Imports shared content into the active profile as an independent copy when the share permission allows copying or practicing. View-only shares cannot be imported.",
request: z.object({ code: z.string().trim().min(4, "请输入分享码").max(40) }),
response: z.object({ kind: z.string(), newId: z.number(), message: z.string() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const share = await loadShareByCode(ctx, args.code);
  if (share.permission === "view") throw new Error("这份分享的权限是「仅查看」，不能导入到档案。");
  const result = await importShareContent(ctx, share, profile);
  const db = ctx.db<typeof schema>();
  await db.update(schema.shares).set({ importCount: share.importCount + 1 }).where(eq(schema.shares.id, share.id));
  ctx.invalidateQueries();
  return result;
},
}),

/* ---- Study groups ---- */

createGroup: defineAction({
description: "Creates a study group with the active profile as admin and returns a random invite code (shown once; can be regenerated). Leaderboard is off unless explicitly enabled.",
request: z.object({
  name: z.string().trim().min(1, "请填写小组名称").max(40),
  leaderboardEnabled: z.boolean().default(false),
}),
response: z.object({ groupId: z.number(), inviteCode: z.string() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const inviteCode = randomCode(3);
  const [group] = await db.insert(schema.studyGroups).values({
    name: args.name, ownerProfileId: profile.id,
    inviteCodeHash: await codeHash(inviteCode),
    leaderboardEnabled: args.leaderboardEnabled ? 1 : 0,
  }).returning();
  if (!group) throw new Error("创建小组失败，请重试。");
  await db.insert(schema.groupMembers).values({ groupId: group.id, profileId: profile.id, role: "admin" });
  ctx.invalidateQueries();
  return { groupId: group.id, inviteCode };
},
}),

joinGroup: defineAction({
description: "Joins a study group by invite code with the active profile as a member.",
request: z.object({ code: z.string().trim().min(4, "请输入邀请码").max(40) }),
response: z.object({ groupId: z.number(), name: z.string(), message: z.string() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const [group] = await db.select().from(schema.studyGroups)
    .where(eq(schema.studyGroups.inviteCodeHash, await codeHash(args.code)));
  if (!group) throw new Error("邀请码无效，请检查后重试。");
  const members = await db.select().from(schema.groupMembers).where(eq(schema.groupMembers.groupId, group.id));
  if (members.some((m) => m.profileId === profile.id)) {
    return { groupId: group.id, name: group.name, message: `你已经是「${group.name}」的成员。` };
  }
  await db.insert(schema.groupMembers).values({ groupId: group.id, profileId: profile.id, role: "member" });
  ctx.invalidateQueries();
  return { groupId: group.id, name: group.name, message: `已加入学习小组「${group.name}」。` };
},
}),

listGroups: defineAction({
description: "Lists study groups the active profile belongs to, with members and roles, shared items with likes/comments, and a leaderboard only when the group enabled it and the member opted in.",
request: z.object({}),
response: z.object({
  groups: z.array(z.object({
    id: z.number(), name: z.string(), myRole: z.string(), leaderboardEnabled: z.boolean(),
    members: z.array(z.object({
      profileId: z.number(), name: z.string(), color: z.string(), role: z.string(),
      stats: z.object({
        attemptCount: z.number(), accuracy: z.number().nullable(), masteredCards: z.number(),
      }).nullable(),
    })),
    items: z.array(z.object({
      id: z.number(), shareId: z.number(), kind: z.string(), kindLabel: z.string(),
      title: z.string(), permission: z.string(), sharedBy: z.string(), status: z.string(),
      likeCount: z.number(), likedByMe: z.boolean(),
      comments: z.array(z.object({ id: z.number(), author: z.string(), content: z.string(), createdAt: z.string() })),
      createdAt: z.string(),
    })),
  })),
}),
async handler(ctx) {
  const profile = await activeProfile(ctx);
  if (!profile) return { groups: [] };
  const db = ctx.db<typeof schema>();
  const myMemberships = await db.select().from(schema.groupMembers)
    .where(eq(schema.groupMembers.profileId, profile.id));
  const groups = [];
  for (const membership of myMemberships) {
    const [group] = await db.select().from(schema.studyGroups).where(eq(schema.studyGroups.id, membership.groupId));
    if (!group) continue;
    const memberRows = await db.select().from(schema.groupMembers).where(eq(schema.groupMembers.groupId, group.id));
    const members = [];
    for (const m of memberRows) {
      const [p] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, m.profileId));
      if (!p) continue;
      const showStats = group.leaderboardEnabled === 1 && privacyOf(p).allowGroupLeaderboard;
      const stats = showStats ? await profileStats(ctx, p.id) : null;
      members.push({
        profileId: p.id, name: p.name, color: p.color, role: m.role,
        stats: stats ? {
          attemptCount: stats.attemptCount, accuracy: stats.accuracy, masteredCards: stats.masteredCards,
        } : null,
      });
    }
    if (group.leaderboardEnabled === 1) {
      members.sort((a, b) => (b.stats?.accuracy ?? -1) - (a.stats?.accuracy ?? -1));
    }
    const itemRows = await db.select().from(schema.groupItems)
      .where(eq(schema.groupItems.groupId, group.id)).orderBy(desc(schema.groupItems.id));
    const items = [];
    for (const item of itemRows) {
      const [share] = await db.select().from(schema.shares).where(eq(schema.shares.id, item.shareId));
      if (!share) continue;
      const [sharer] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, item.createdByProfileId));
      const reactions = await db.select().from(schema.groupComments)
        .where(eq(schema.groupComments.groupItemId, item.id)).orderBy(asc(schema.groupComments.id));
      const comments = [];
      for (const c of reactions.filter((r) => r.kind === "comment")) {
        const [author] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, c.profileId));
        comments.push({
          id: c.id, author: author?.name ?? "已离开的成员", content: c.content,
          createdAt: c.createdAt.toISOString(),
        });
      }
      const likes = reactions.filter((r) => r.kind === "like");
      items.push({
        id: item.id, shareId: share.id, kind: share.kind,
        kindLabel: SHARE_KIND_LABEL[share.kind] ?? share.kind, title: share.title,
        permission: share.permission, sharedBy: sharer?.name ?? "一位成员",
        status: share.revokedAt ? "revoked"
          : share.expiresAt && share.expiresAt.getTime() <= Date.now() ? "expired" : "active",
        likeCount: likes.length, likedByMe: likes.some((l) => l.profileId === profile.id),
        comments, createdAt: item.createdAt.toISOString(),
      });
    }
    groups.push({
      id: group.id, name: group.name, myRole: membership.role,
      leaderboardEnabled: group.leaderboardEnabled === 1, members, items,
    });
  }
  return { groups };
},
}),

updateGroup: defineAction({
description: "Renames a study group or toggles its leaderboard (admin only).",
request: z.object({
  groupId: z.number().int(),
  name: z.string().trim().min(1, "请填写小组名称").max(40),
  leaderboardEnabled: z.boolean(),
}),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const [membership] = await db.select().from(schema.groupMembers)
    .where(and(eq(schema.groupMembers.groupId, args.groupId), eq(schema.groupMembers.profileId, profile.id)));
  if (!membership || membership.role !== "admin") throw new Error("只有小组管理员可以修改小组设置。");
  await db.update(schema.studyGroups).set({
    name: args.name, leaderboardEnabled: args.leaderboardEnabled ? 1 : 0,
  }).where(eq(schema.studyGroups.id, args.groupId));
  ctx.invalidateQueries();
  return { ok: true };
},
}),

regenerateGroupInvite: defineAction({
description: "Regenerates a study group's invite code (admin only); the old code stops working.",
request: z.object({ groupId: z.number().int() }),
response: z.object({ inviteCode: z.string() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const [membership] = await db.select().from(schema.groupMembers)
    .where(and(eq(schema.groupMembers.groupId, args.groupId), eq(schema.groupMembers.profileId, profile.id)));
  if (!membership || membership.role !== "admin") throw new Error("只有小组管理员可以重置邀请码。");
  const inviteCode = randomCode(3);
  await db.update(schema.studyGroups).set({ inviteCodeHash: await codeHash(inviteCode) })
    .where(eq(schema.studyGroups.id, args.groupId));
  ctx.invalidateQueries();
  return { inviteCode };
},
}),

setGroupMemberRole: defineAction({
description: "Changes a group member's role between admin, member and viewer (admin only).",
request: z.object({
  groupId: z.number().int(), profileId: z.number().int(),
  role: z.enum(["admin", "member", "viewer"]),
}),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const [mine] = await db.select().from(schema.groupMembers)
    .where(and(eq(schema.groupMembers.groupId, args.groupId), eq(schema.groupMembers.profileId, profile.id)));
  if (!mine || mine.role !== "admin") throw new Error("只有小组管理员可以调整成员角色。");
  await db.update(schema.groupMembers).set({ role: args.role })
    .where(and(eq(schema.groupMembers.groupId, args.groupId), eq(schema.groupMembers.profileId, args.profileId)));
  ctx.invalidateQueries();
  return { ok: true };
},
}),

leaveGroup: defineAction({
description: "Leaves a study group, or removes another member when called by an admin.",
request: z.object({
  groupId: z.number().int(),
  profileId: z.number().int().nullable().default(null),
}),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const targetId = args.profileId ?? profile.id;
  if (targetId !== profile.id) {
    const [mine] = await db.select().from(schema.groupMembers)
      .where(and(eq(schema.groupMembers.groupId, args.groupId), eq(schema.groupMembers.profileId, profile.id)));
    if (!mine || mine.role !== "admin") throw new Error("只有小组管理员可以移除其他成员。");
  }
  await db.delete(schema.groupMembers)
    .where(and(eq(schema.groupMembers.groupId, args.groupId), eq(schema.groupMembers.profileId, targetId)));
  ctx.invalidateQueries();
  return { ok: true };
},
}),

shareToGroup: defineAction({
description: "Shares content from the active profile into a study group the profile belongs to (viewer-role members cannot share).",
request: z.object({
  groupId: z.number().int(),
  kind: z.enum(["material", "guide", "cards", "set", "listening", "writing", "progress"]),
  refId: z.number().int().default(0),
  permission: z.enum(["view", "copy", "practice"]).default("copy"),
  include: z.object({
    guide: z.boolean().default(false), cards: z.boolean().default(false),
    answers: z.boolean().default(false), transcript: z.boolean().default(false),
    essay: z.boolean().default(false), feedback: z.boolean().default(false),
    mistakes: z.boolean().default(false), progress: z.boolean().default(false),
    audio: z.boolean().default(false),
  }).default({ guide: false, cards: false, answers: false, transcript: false, essay: false, feedback: false, mistakes: false, progress: false, audio: false }),
}),
response: z.object({ itemId: z.number(), title: z.string() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const [membership] = await db.select().from(schema.groupMembers)
    .where(and(eq(schema.groupMembers.groupId, args.groupId), eq(schema.groupMembers.profileId, profile.id)));
  if (!membership) throw new Error("你不是这个小组的成员。");
  if (membership.role === "viewer") throw new Error("「仅查看」角色不能向小组分享内容。");
  const title = await shareTargetTitle(ctx, profile.id, args.kind, args.refId);
  const include: ShareInclude = { ...args.include };
  if (args.kind === "progress") include.progress = true;
  const [share] = await db.insert(schema.shares).values({
    codeHash: await codeHash(randomCode(4)), ownerProfileId: profile.id, kind: args.kind,
    refId: args.refId, title, permission: args.permission,
    includeJson: JSON.stringify(include), expiresAt: null,
  }).returning();
  if (!share) throw new Error("分享到小组失败，请重试。");
  const [item] = await db.insert(schema.groupItems).values({
    groupId: args.groupId, shareId: share.id, createdByProfileId: profile.id,
  }).returning();
  if (!item) throw new Error("分享到小组失败，请重试。");
  ctx.invalidateQueries();
  return { itemId: item.id, title };
},
}),

previewGroupItem: defineAction({
description: "Previews a study-group shared item; only current group members can preview.",
request: z.object({ itemId: z.number().int() }),
response: z.object({ preview: sharePreviewSchema }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const [item] = await db.select().from(schema.groupItems).where(eq(schema.groupItems.id, args.itemId));
  if (!item) throw new Error("找不到这条小组分享。");
  const [membership] = await db.select().from(schema.groupMembers)
    .where(and(eq(schema.groupMembers.groupId, item.groupId), eq(schema.groupMembers.profileId, profile.id)));
  if (!membership) throw new Error("你不是这个小组的成员，不能查看小组分享。");
  const [share] = await db.select().from(schema.shares).where(eq(schema.shares.id, item.shareId));
  if (!share) throw new Error("这条分享已被删除。");
  if (share.revokedAt) throw new Error("这份分享已被作者撤销。");
  if (share.expiresAt && share.expiresAt.getTime() <= Date.now()) throw new Error("这份分享已过期。");
  return { preview: await buildSharePreview(ctx, share) };
},
}),

importGroupItem: defineAction({
description: "Imports a study-group shared item into the active profile as a copy. Viewer-role members and view-only shares cannot import.",
request: z.object({ itemId: z.number().int() }),
response: z.object({ kind: z.string(), newId: z.number(), message: z.string() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const [item] = await db.select().from(schema.groupItems).where(eq(schema.groupItems.id, args.itemId));
  if (!item) throw new Error("找不到这条小组分享。");
  const [membership] = await db.select().from(schema.groupMembers)
    .where(and(eq(schema.groupMembers.groupId, item.groupId), eq(schema.groupMembers.profileId, profile.id)));
  if (!membership) throw new Error("你不是这个小组的成员，不能导入小组分享。");
  if (membership.role === "viewer") throw new Error("「仅查看」角色不能导入小组分享。");
  const [share] = await db.select().from(schema.shares).where(eq(schema.shares.id, item.shareId));
  if (!share) throw new Error("这条分享已被删除。");
  if (share.revokedAt) throw new Error("这份分享已被作者撤销。");
  if (share.expiresAt && share.expiresAt.getTime() <= Date.now()) throw new Error("这份分享已过期。");
  if (share.permission === "view") throw new Error("这份分享的权限是「仅查看」，不能导入。");
  const result = await importShareContent(ctx, share, profile);
  await db.update(schema.shares).set({ importCount: share.importCount + 1 }).where(eq(schema.shares.id, share.id));
  ctx.invalidateQueries();
  return result;
},
}),

likeGroupItem: defineAction({
description: "Toggles a like on a study-group shared item.",
request: z.object({ itemId: z.number().int() }),
response: z.object({ liked: z.boolean() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const [item] = await db.select().from(schema.groupItems).where(eq(schema.groupItems.id, args.itemId));
  if (!item) throw new Error("找不到这条小组分享。");
  const [membership] = await db.select().from(schema.groupMembers)
    .where(and(eq(schema.groupMembers.groupId, item.groupId), eq(schema.groupMembers.profileId, profile.id)));
  if (!membership) throw new Error("你不是这个小组的成员。");
  const existing = (await db.select().from(schema.groupComments)
    .where(eq(schema.groupComments.groupItemId, args.itemId)))
    .find((r) => r.kind === "like" && r.profileId === profile.id);
  if (existing) {
    await db.delete(schema.groupComments).where(eq(schema.groupComments.id, existing.id));
    ctx.invalidateQueries();
    return { liked: false };
  }
  await db.insert(schema.groupComments).values({
    groupItemId: args.itemId, profileId: profile.id, kind: "like", content: "",
  });
  ctx.invalidateQueries();
  return { liked: true };
},
}),

commentGroupItem: defineAction({
description: "Adds a comment to a study-group shared item (members and admins; viewer role cannot comment).",
request: z.object({
  itemId: z.number().int(),
  content: z.string().trim().min(1, "请输入留言内容").max(500),
}),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  const [item] = await db.select().from(schema.groupItems).where(eq(schema.groupItems.id, args.itemId));
  if (!item) throw new Error("找不到这条小组分享。");
  const [membership] = await db.select().from(schema.groupMembers)
    .where(and(eq(schema.groupMembers.groupId, item.groupId), eq(schema.groupMembers.profileId, profile.id)));
  if (!membership) throw new Error("你不是这个小组的成员。");
  if (membership.role === "viewer") throw new Error("「仅查看」角色不能留言。");
  await db.insert(schema.groupComments).values({
    groupItemId: args.itemId, profileId: profile.id, kind: "comment", content: args.content,
  });
  ctx.invalidateQueries();
  return { ok: true };
},
}),


/* ---- Email + password login ---- */

emailRegister: defineAction({
description: "Registers a new learner profile with email + password (PBKDF2-hashed, never plain text) and signs in. No verification email is sent yet.",
request: z.object({
  email: z.string().trim().max(254),
  password: z.string().max(128),
  name: z.string().trim().max(30).default(""),
}),
response: z.object({ profile: profileOutSchema, sessionToken: z.string() }),
async handler(ctx, args) {
  const email = normalizeEmail(args.email);
  assertEmailFormat(email);
  assertPasswordStrength(args.password);
  if (await findProfileByEmail(ctx, email)) {
    throw new Error("该邮箱已注册，请直接用邮箱和密码登录。");
  }
  const googleProfile = await findGoogleProfileByEmail(ctx, email);
  if (googleProfile && !googleProfile.passwordHash) {
    throw new Error("该邮箱已通过 Google 登录注册，请使用上方「使用 Google 登录」进入，不要重复注册。");
  }
  const db = ctx.db<typeof schema>();
  let row: ProfileRow | undefined;
  try {
    [row] = await db.insert(schema.profiles).values({
      ownerKey: viewerKey(ctx),
      name: args.name || email.split("@")[0] || "学习者",
      color: "#1d6fb8", category: "school",
      email, passwordHash: await hashPassword(args.password),
      // emailVerifiedAt stays null until a verification-mail flow exists.
    }).returning();
  } catch {
    // Unique index race: another request registered the same email first.
    throw new Error("该邮箱已注册，请直接用邮箱和密码登录。");
  }
  if (!row) throw new Error("注册失败，请重试。");
  const session = await startEmailSession(ctx, row);
  ctx.invalidateQueries();
  return { profile: await profileOut(ctx, session.profile), sessionToken: session.sessionToken };
},
}),

emailLogin: defineAction({
description: "Signs in with email + password. Errors are uniform so they do not reveal whether an account exists; repeated failures lock the account briefly.",
request: z.object({
  email: z.string().trim().max(254),
  password: z.string().max(128),
}),
response: z.object({ profile: profileOutSchema, sessionToken: z.string() }),
async handler(ctx, args) {
  const email = normalizeEmail(args.email);
  assertEmailFormat(email);
  const profile = await findProfileByEmail(ctx, email);
  if (profile?.passwordLockedUntil && profile.passwordLockedUntil.getTime() > Date.now()) {
    const mins = Math.max(1, Math.ceil((profile.passwordLockedUntil.getTime() - Date.now()) / 60000));
    throw new Error(`密码输入错误次数过多，已暂时锁定，请 ${mins} 分钟后再试。`);
  }
  const ok = await verifyPassword(args.password, profile?.passwordHash ?? null);
  if (!profile || !ok) {
    if (profile) {
      const db = ctx.db<typeof schema>();
      const fails = profile.passwordFailCount + 1;
      await db.update(schema.profiles).set({
        passwordFailCount: fails,
        passwordLockedUntil: fails >= 5 ? new Date(Date.now() + 5 * 60000) : null,
      }).where(eq(schema.profiles.id, profile.id));
      if (fails >= 5) throw new Error("邮箱或密码不正确，错误次数过多，已锁定 5 分钟。");
    }
    throw new Error(EMAIL_LOGIN_ERR);
  }
  if (profile.passwordFailCount) {
    const db = ctx.db<typeof schema>();
    await db.update(schema.profiles)
      .set({ passwordFailCount: 0, passwordLockedUntil: null })
      .where(eq(schema.profiles.id, profile.id));
    profile.passwordFailCount = 0;
    profile.passwordLockedUntil = null;
  }
  const session = await startEmailSession(ctx, profile);
  ctx.invalidateQueries();
  return { profile: await profileOut(ctx, session.profile), sessionToken: session.sessionToken };
},
}),

emailSession: defineAction({
description: "Restores an email sign-in session from its token and switches to the bound profile.",
request: z.object({ token: z.string().min(16).max(200) }),
response: z.object({ profile: profileOutSchema }),
async handler(ctx, args) {
  const db = ctx.db<typeof schema>();
  const [session] = await db.select().from(schema.authSessions)
    .where(eq(schema.authSessions.tokenHash, await sha256Hex(args.token)));
  if (!session || session.kind !== "email" || session.expiresAt.getTime() <= Date.now()) {
    throw new Error("邮箱登录会话已过期，请重新登录。");
  }
  const [profile] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, session.profileId));
  if (!profile || !profile.email || !profile.passwordHash) {
    throw new Error("邮箱账号已不存在，请重新登录。");
  }
  if (profile.ownerKey !== viewerKey(ctx)) {
    await db.update(schema.profiles).set({ ownerKey: viewerKey(ctx) }).where(eq(schema.profiles.id, profile.id));
    profile.ownerKey = viewerKey(ctx);
  }
  await setActiveProfile(ctx, profile.id);
  ctx.invalidateQueries();
  return { profile: await profileOut(ctx, profile) };
},
}),

emailLogout: defineAction({
description: "Signs out of the email account on this device (revokes the session token) and locks to guest mode. Profile data is kept.",
request: z.object({ token: z.string().max(200).default("") }),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
  const db = ctx.db<typeof schema>();
  if (args.token) {
    await db.delete(schema.authSessions)
      .where(eq(schema.authSessions.tokenHash, await sha256Hex(args.token)));
  }
  await setActiveProfile(ctx, null);
  ctx.invalidateQueries();
  return { ok: true };
},
}),

changePassword: defineAction({
description: "Changes the active email account's password after verifying the current one; other sessions are revoked and a fresh session token is issued.",
request: z.object({
  currentPassword: z.string().max(128),
  newPassword: z.string().max(128),
}),
response: z.object({ ok: z.boolean(), sessionToken: z.string() }),
async handler(ctx, args) {
  const profile = await requireProfile(ctx);
  if (!profile.email || !profile.passwordHash) {
    throw new Error("当前档案不是邮箱账号，没有可修改的密码。");
  }
  assertPasswordStrength(args.newPassword);
  if (!(await verifyPassword(args.currentPassword, profile.passwordHash))) {
    throw new Error("当前密码不正确。");
  }
  const db = ctx.db<typeof schema>();
  await db.update(schema.profiles).set({
    passwordHash: await hashPassword(args.newPassword),
    passwordFailCount: 0, passwordLockedUntil: null, updatedAt: new Date(),
  }).where(eq(schema.profiles.id, profile.id));
  await db.delete(schema.authSessions).where(eq(schema.authSessions.profileId, profile.id));
  const session = await startEmailSession(ctx, profile);
  ctx.invalidateQueries();
  return { ok: true, sessionToken: session.sessionToken };
},
}),

/* ---- Google Sign-In (configurable; see helpers note) ---- */

setGoogleClientId: defineAction({
description: "Saves the public Google OAuth Web Client ID (owner only) to enable Google Sign-In. Client secrets must never be entered here or in the client.",
request: z.object({
  clientId: z.string().trim().max(200).default(""),
}),
response: z.object({ configured: z.boolean() }),
async handler(ctx, args) {
  if (!(ctx.viewer?.isOwner === true || !ctx.viewer)) {
    throw new Error("只有站长可以配置 Google 登录（通过 Cloudflare 环境变量 GOOGLE_CLIENT_ID）。");
  }
  const db = ctx.db<typeof schema>();
  if (!args.clientId) {
    await db.delete(schema.settings).where(eq(schema.settings.key, "googleClientId"));
    ctx.invalidateQueries();
    return { configured: false };
  }
  if (!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(args.clientId)) {
    throw new Error("Client ID 格式不正确，应形如 xxxx.apps.googleusercontent.com（这是公开标识，不是密钥）。");
  }
  await setSetting(ctx, "googleClientId", args.clientId);
  ctx.invalidateQueries();
  return { configured: true };
},
}),

beginGoogleLogin: defineAction({
description: "Starts Google Sign-In by issuing a one-time nonce that the server later checks inside the Google ID token.",
request: z.object({}),
response: z.object({ clientId: z.string(), nonce: z.string() }),
async handler(ctx) {
  const clientId = await googleClientId(ctx);
  if (!clientId) throw new Error("Google 登录尚未配置：需要站长在 Google Cloud 创建 OAuth Web Client，并把 Client ID 设置到环境变量 GOOGLE_CLIENT_ID。");
  const nonce = randomHex(24);
  const db = ctx.db<typeof schema>();
  await db.insert(schema.authNonces).values({
    nonceHash: await sha256Hex(nonce), viewerKey: viewerKey(ctx),
    expiresAt: new Date(Date.now() + 10 * 60000),
  });
  return { clientId, nonce };
},
}),

googleLogin: defineAction({
description: "Verifies a Google ID token server-side (signature, issuer, audience, expiry, nonce), then signs into the learner profile bound to that Google account, creating it on first login and optionally merging an existing profile's data. Never collects a Google password.",
request: z.object({
  credential: z.string().min(20).max(8000),
  nonce: z.string().min(8).max(200),
  mergeProfileId: z.number().int().nullable().default(null),
  mergePin: z.string().max(6).default(""),
}),
response: z.object({
  profile: profileOutSchema, sessionToken: z.string(), created: z.boolean(), merged: z.boolean(),
}),
async handler(ctx, args) {
  const clientId = await googleClientId(ctx);
  if (!clientId) throw new Error("Google 登录尚未配置，无法登录。");
  const db = ctx.db<typeof schema>();
  const nonceHash = await sha256Hex(args.nonce);
  const [nonceRow] = await db.select().from(schema.authNonces).where(eq(schema.authNonces.nonceHash, nonceHash));
  if (!nonceRow || nonceRow.usedAt || nonceRow.expiresAt.getTime() <= Date.now()
    || nonceRow.viewerKey !== viewerKey(ctx)) {
    throw new Error("登录请求已过期或无效，请重新点击 Google 登录。");
  }
  const claims = await verifyGoogleIdToken(args.credential, clientId);
  if (claims.nonce !== args.nonce) throw new Error("Google 登录凭证与本次请求不匹配（nonce 校验失败）。");
  await db.update(schema.authNonces).set({ usedAt: new Date() }).where(eq(schema.authNonces.id, nonceRow.id));

  let [profile] = await db.select().from(schema.profiles).where(eq(schema.profiles.googleSub, claims.sub));
  let created = false;
  if (!profile) {
    const [row] = await db.insert(schema.profiles).values({
      ownerKey: viewerKey(ctx),
      name: claims.name?.trim() || claims.email?.split("@")[0] || "Google 学习者",
      color: "#0e7c7b", category: "school",
      googleSub: claims.sub, googleEmail: claims.email ?? null, googleName: claims.name ?? null,
    }).returning();
    if (!row) throw new Error("创建 Google 档案失败，请重试。");
    profile = row;
    created = true;
  } else {
    // Identity proven by Google: bind this profile to the current Space identity
    // and refresh the imported name/email.
    const [row] = await db.update(schema.profiles).set({
      ownerKey: viewerKey(ctx),
      googleEmail: claims.email ?? profile.googleEmail,
      googleName: claims.name ?? profile.googleName,
      updatedAt: new Date(),
    }).where(eq(schema.profiles.id, profile.id)).returning();
    if (row) profile = row;
  }
  // Import the Google avatar into owned blob storage (best-effort).
  if (claims.picture && !profile.googleAvatarBlobKey) {
    try {
      const res = await fetch(claims.picture);
      if (res.ok) {
        const contentType = res.headers.get("content-type") ?? "image/jpeg";
        if (contentType.startsWith("image/")) {
          const bytes = new Uint8Array(await res.arrayBuffer());
          if (bytes.length > 0 && bytes.length < 2_000_000) {
            const key = `profiles/${profile.id}/google-avatar`;
            if (await ctx.blobs.put(key, bytes, { contentType })) {
              await db.update(schema.profiles).set({ googleAvatarBlobKey: key })
                .where(eq(schema.profiles.id, profile.id));
              profile = { ...profile, googleAvatarBlobKey: key };
            }
          }
        }
      }
    } catch { /* initial-letter avatar remains */ }
  }
  let merged = false;
  if (args.mergeProfileId && args.mergeProfileId !== profile.id) {
    const [source] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, args.mergeProfileId));
    if (source && source.ownerKey === viewerKey(ctx) && !source.googleSub) {
      await verifyPin(ctx, source, args.mergePin);
      await mergeProfileData(ctx, source.id, profile.id);
      merged = true;
    }
  }
  const sessionToken = randomHex(32);
  await db.insert(schema.googleSessions).values({
    tokenHash: await sha256Hex(sessionToken), profileId: profile.id, googleSub: claims.sub,
    expiresAt: new Date(Date.now() + 30 * 86400000),
  });
  await setActiveProfile(ctx, profile.id);
  ctx.invalidateQueries();
  return { profile: await profileOut(ctx, profile), sessionToken, created, merged };
},
}),

googleSession: defineAction({
description: "Restores a Google sign-in session from its token and switches to the bound profile.",
request: z.object({ token: z.string().min(16).max(200) }),
response: z.object({ profile: profileOutSchema }),
async handler(ctx, args) {
  const db = ctx.db<typeof schema>();
  const [session] = await db.select().from(schema.googleSessions)
    .where(eq(schema.googleSessions.tokenHash, await sha256Hex(args.token)));
  if (!session || session.expiresAt.getTime() <= Date.now()) {
    throw new Error("Google 登录会话已过期，请重新登录。");
  }
  const [profile] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, session.profileId));
  if (!profile || profile.googleSub !== session.googleSub) throw new Error("Google 绑定已解除，请重新登录。");
  if (profile.ownerKey !== viewerKey(ctx)) {
    await db.update(schema.profiles).set({ ownerKey: viewerKey(ctx) }).where(eq(schema.profiles.id, profile.id));
    profile.ownerKey = viewerKey(ctx);
  }
  await setActiveProfile(ctx, profile.id);
  ctx.invalidateQueries();
  return { profile: await profileOut(ctx, profile) };
},
}),

googleLogout: defineAction({
description: "Signs out of Google on this device (revokes the session token) and locks to guest mode. Profile data is kept.",
request: z.object({ token: z.string().max(200).default("") }),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
  const db = ctx.db<typeof schema>();
  if (args.token) {
    await db.delete(schema.googleSessions)
      .where(eq(schema.googleSessions.tokenHash, await sha256Hex(args.token)));
  }
  await setActiveProfile(ctx, null);
  ctx.invalidateQueries();
  return { ok: true };
},
}),

unlinkGoogle: defineAction({
description: "Unlinks Google from the active profile and revokes its sessions. The profile and its data remain as a PIN profile.",
request: z.object({}),
response: z.object({ ok: z.boolean() }),
async handler(ctx) {
  const profile = await requireProfile(ctx);
  const db = ctx.db<typeof schema>();
  await db.delete(schema.googleSessions).where(eq(schema.googleSessions.profileId, profile.id));
  await db.update(schema.profiles).set({
    googleSub: null, googleEmail: null, googleName: null, updatedAt: new Date(),
  }).where(eq(schema.profiles.id, profile.id));
  ctx.invalidateQueries();
  return { ok: true };
},
}),

submitFeedback: defineAction({
description: "Submits user feedback (bug / suggestion / other). Guests and signed-in users may submit; rate-limited per browser.",
request: z.object({
  type: z.enum(["bug", "suggestion", "other"]).default("other"),
  content: z.string().trim().min(2, "请写一下具体问题或建议").max(2000, "内容太长了，请控制在 2000 字以内"),
  email: z.string().trim().max(120).default(""),
  page: z.string().trim().max(60).default(""),
}),
response: z.object({ ok: z.boolean(), id: z.number() }),
async handler(ctx, args) {
  if (args.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args.email)) {
    throw new Error("联系邮箱格式不正确，不想留邮箱可以留空。");
  }
  const db = ctx.db<typeof schema>();
  const key = viewerKey(ctx);
  const since = new Date(Date.now() - 10 * 60 * 1000);
  const recent = await db.select({ id: schema.feedback.id }).from(schema.feedback)
    .where(and(eq(schema.feedback.viewerKey, key), sql`${schema.feedback.createdAt} >= ${since.getTime()}`));
  if (recent.length >= 5) throw new Error("反馈提交太频繁了，请稍后再试。");
  const profile = await activeProfile(ctx);
  const [row] = await db.insert(schema.feedback).values({
    profileId: profile?.id ?? null,
    email: args.email.toLowerCase() || profile?.email || profile?.googleEmail || null,
    type: args.type, content: args.content, page: args.page, viewerKey: key,
  }).returning({ id: schema.feedback.id });
  return { ok: true, id: row!.id };
},
}),

getAiQuota: defineAction({
description: "Returns the current user's daily AI generation usage and limit (admin unlimited).",
request: z.object({}),
response: z.object({ used: z.number(), limit: z.number(), remaining: z.number(), unlimited: z.boolean() }),
async handler(ctx) {
  const profile = await activeProfile(ctx);
  const unlimited = isAdminProfile(ctx, profile);
  const used = unlimited ? 0 : await aiQuotaUsed(ctx, profile);
  return { used, limit: AI_DAILY_LIMIT, remaining: Math.max(0, AI_DAILY_LIMIT - used), unlimited };
},
}),

getAdminOverview: defineAction({
description: "Site overview for the admin section: profile/material/feedback counts and today's AI calls (admin only).",
request: z.object({}),
response: z.object({
  profileCount: z.number(), materialCount: z.number(), questionSetCount: z.number(),
  feedbackTotal: z.number(), feedbackUnread: z.number(), aiCallsToday: z.number(),
  aiDailyLimit: z.number(),
}),
async handler(ctx) {
  await requireAdmin(ctx);
  const db = ctx.db<typeof schema>();
  const count = async (rows: Promise<{ id: number }[]>) => (await rows).length;
  const [profileCount, materialCount, questionSetCount, feedbackTotal, feedbackUnread] = await Promise.all([
    count(db.select({ id: schema.profiles.id }).from(schema.profiles)),
    count(db.select({ id: schema.materials.id }).from(schema.materials)),
    count(db.select({ id: schema.questionSets.id }).from(schema.questionSets)),
    count(db.select({ id: schema.feedback.id }).from(schema.feedback)),
    count(db.select({ id: schema.feedback.id }).from(schema.feedback).where(eq(schema.feedback.status, "unread"))),
  ]);
  const aiCallsToday = Number(await getSetting(ctx, `aiCalls:${todayKey()}`) ?? 0) || 0;
  return { profileCount, materialCount, questionSetCount, feedbackTotal, feedbackUnread, aiCallsToday, aiDailyLimit: AI_DAILY_LIMIT };
},
}),

listFeedback: defineAction({
description: "Lists user feedback, newest first (site owner only, verified server-side by profile email).",
request: z.object({ limit: z.number().int().min(1).max(200).default(100) }),
response: z.object({ items: z.array(feedbackOutSchema), unreadCount: z.number() }),
async handler(ctx, args) {
  await requireAdmin(ctx);
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.feedback)
    .orderBy(desc(schema.feedback.id)).limit(args.limit);
  const unread = await db.select({ id: schema.feedback.id }).from(schema.feedback)
    .where(eq(schema.feedback.status, "unread"));
  return {
    items: rows.map((r) => ({
      id: r.id, profileId: r.profileId, email: r.email, type: r.type,
      content: r.content, page: r.page, status: r.status,
      createdAt: r.createdAt.toISOString(),
    })),
    unreadCount: unread.length,
  };
},
}),

updateFeedbackStatus: defineAction({
description: "Updates a feedback item's status: unread / read / done (site owner only).",
request: z.object({
  id: z.number().int(),
  status: z.enum(["unread", "read", "done"]),
}),
response: z.object({ ok: z.boolean() }),
async handler(ctx, args) {
  await requireAdmin(ctx);
  const db = ctx.db<typeof schema>();
  await db.update(schema.feedback).set({ status: args.status })
    .where(eq(schema.feedback.id, args.id));
  ctx.invalidateQueries();
  return { ok: true };
},
}),

} satisfies ActionsModule;
