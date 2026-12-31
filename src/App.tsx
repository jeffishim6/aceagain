import { createContext, useContext, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, setFailureNoticeText, fileToBase64 } from "./sdk-client";
import { actionFields } from "./fields";
import { PdfViewer } from "./pdf";
import {
  AlarmClock, BookOpen, Brain, CalendarDays, Check, ChevronLeft, Clock, FileText, Flag, Flame,
  GraduationCap, Layers, Lightbulb, ListChecks, ListOrdered, Loader2, MessageCircleQuestion,
  Headphones, Mic, NotebookPen, Pause, Pencil, Play, Plus, RotateCcw, Search, Sparkles, Square, Target, Timer, Trash2, Volume2,
  TrendingUp, Upload, X, XCircle, CheckCircle2, PenLine, Copy, Download, History, Languages,
  Share2, Users, Lock, LogOut, ShieldCheck, KeyRound, Heart, MessageSquare, User, Mail, Eye, EyeOff,
} from "lucide-react";
import type { Actions } from "../server/actions";
import { api, type ApiResponse } from "./api";
import { applyLanguage, initialLanguage, type UiLang } from "./i18n";
import { unitsFor } from "./units";

setFailureNoticeText(() => "操作失败，请稍后重试。");
const FIELDS = actionFields<typeof Actions>();

type Dashboard = ApiResponse<typeof api, "getDashboard">;
type MaterialDetail = ApiResponse<typeof api, "getMaterial">;
type MaterialItem = Dashboard["materials"][number];
type QuestionSet = ApiResponse<typeof api, "getQuestionSet">;
type MaterialTab = "guide" | "cards" | "practice" | "source";
type View =
  | { name: "home" } | { name: "material"; id: number; tab?: MaterialTab } | { name: "quiz"; setId: number }
  | { name: "mistakes" } | { name: "tutor" } | { name: "progress" }
  | { name: "audio"; tab: "listening" | "speaking"; materialId?: number; listeningId?: number }
  | { name: "writing"; materialId?: number }
  | { name: "account" };

const SUBJECTS = ["数学", "语文", "英语", "科学", "物理", "化学", "生物", "历史", "地理", "计算机", "政治", "其他"];
const KIND_LABEL: Record<string, string> = { practice: "专项练习", exam: "模拟考试", mistake_retry: "错题同类题", weak_focus: "薄弱强化", listening: "听力练习" };
const QTYPE_LABEL: Record<string, string> = { choice: "选择题", truefalse: "判断题", fill: "填空题", short: "简答题" };

type CategoryKey = "school" | "ap" | "sat" | "act" | "toefl" | "ielts" | "cet4" | "cet6" | "zhongkao" | "gaokao" | "kaoyan" | "tem4" | "tem8" | "ib" | "alevel" | "gre_gmat" | "university" | "custom";
const CATEGORIES: { key: CategoryKey; label: string; subs: string[]; targetHint: string; formatNote: string }[] = [
  { key: "school", label: "学校课程", subs: SUBJECTS.slice(0, -1), targetHint: "例如：期末 90 分", formatNote: "按教材知识点与课堂考法出题。" },
  { key: "ap", label: "AP 考试", subs: ["AP Calculus AB", "AP Calculus BC", "AP Biology", "AP Chemistry", "AP Physics 1", "AP Physics 2", "AP Physics C", "AP US History (APUSH)", "AP World History", "AP English Language", "AP English Literature", "AP Computer Science A", "AP Computer Science Principles", "AP Statistics", "AP Microeconomics", "AP Macroeconomics", "AP Psychology", "AP Environmental Science", "AP Human Geography"], targetHint: "目标分 1-5，例如：5 分", formatNote: "MCQ + FRQ 混合，FRQ 按评分标准（rubric）得分点批改。" },
  { key: "sat", label: "SAT", subs: ["Reading and Writing", "Math"], targetHint: "目标总分，例如：1500", formatNote: "按 SAT section 风格与限时节奏出题。" },
  { key: "act", label: "ACT", subs: ["English", "Math", "Reading", "Science", "Writing"], targetHint: "目标总分 1-36，例如：32", formatNote: "按 ACT 各 section 风格出题，强调速度。" },
  { key: "toefl", label: "TOEFL 托福", subs: ["Reading", "Listening", "Speaking", "Writing"], targetHint: "目标总分 0-120，例如：105", formatNote: "听力真实音频、口语录音在「听口」页；综合写作与学术讨论在「写作」页按 0-5 分批改。" },
  { key: "ielts", label: "IELTS 雅思", subs: ["Listening", "Reading", "Writing Task 1", "Writing Task 2", "Speaking Part 1", "Speaking Part 2", "Speaking Part 3"], targetHint: "目标 Band，例如：Band 7.5", formatNote: "听力真实音频、口语录音在「听口」页；写作 Task 1/2 在「写作」页按四项 Band 标准批改。" },
  { key: "cet4", label: "四级 CET-4", subs: ["写作", "听力", "阅读 · 选词填空", "阅读 · 长篇阅读/信息匹配", "阅读 · 仔细阅读", "翻译", "词汇"], targetHint: "目标分（满分 710），例如：550", formatNote: "按四级真实题型：写作、听力、阅读三部分、翻译；听力真实音频在「听口」页。" },
  { key: "cet6", label: "六级 CET-6", subs: ["写作", "听力", "阅读 · 选词填空", "阅读 · 长篇阅读/信息匹配", "阅读 · 仔细阅读", "翻译", "词汇"], targetHint: "目标分（满分 710），例如：550", formatNote: "按六级真实题型组织，难度高于四级；听力真实音频在「听口」页。" },
  { key: "zhongkao", label: "中考", subs: ["语文", "数学", "英语", "物理", "化学", "生物", "历史", "地理", "政治"], targetHint: "目标总分，例如：650", formatNote: "按中考课标与常见题型出题，强调基础分。" },
  { key: "gaokao", label: "高考", subs: ["语文", "数学", "英语", "物理", "化学", "生物", "历史", "地理", "政治"], targetHint: "目标总分，例如：620", formatNote: "按高考命题风格与得分步骤出题。" },
  { key: "kaoyan", label: "考研英语", subs: ["英语一 · 完形填空", "英语一 · 阅读", "英语一 · 新题型", "英语一 · 翻译", "英语一 · 写作", "英语二 · 完形填空", "英语二 · 阅读", "英语二 · 新题型", "英语二 · 翻译", "英语二 · 写作"], targetHint: "目标分（满分 100），例如：75", formatNote: "区分英语一/二，按完形、阅读、新题型、翻译、写作组织。" },
  { key: "tem4", label: "专四 TEM-4", subs: ["听写", "听力理解", "语言知识", "完形填空", "阅读", "写作"], targetHint: "目标等级，例如：良好", formatNote: "按专四题型组织；听写/听力真实音频在「听口」页。" },
  { key: "tem8", label: "专八 TEM-8", subs: ["听力", "阅读", "语言运用", "翻译", "写作"], targetHint: "目标等级，例如：良好", formatNote: "按专八题型组织；听力真实音频在「听口」页。" },
  { key: "ib", label: "IB", subs: ["Mathematics AA", "Mathematics AI", "Biology", "Chemistry", "Physics", "English A", "History", "Economics", "Computer Science", "TOK"], targetHint: "目标等级 1-7，例如：7", formatNote: "按 IB Paper 与 markscheme 要点出题。" },
  { key: "alevel", label: "A-Level / GCSE", subs: ["Mathematics", "Further Mathematics", "Physics", "Chemistry", "Biology", "Economics", "Computer Science", "English Literature"], targetHint: "目标等级，例如：A*", formatNote: "按 mark scheme 得分点与 command words 出题。" },
  { key: "gre_gmat", label: "GRE / GMAT", subs: ["GRE Verbal", "GRE Quant", "GRE Analytical Writing", "GMAT Quant", "GMAT Verbal", "GMAT Data Insights"], targetHint: "目标分，例如：GRE 330", formatNote: "强调逻辑推理与限时。" },
  { key: "university", label: "大学课程", subs: ["高等数学", "线性代数", "概率统计", "大学物理", "数据结构", "操作系统", "微观经济学", "宏观经济学"], targetHint: "例如：期末 90 分", formatNote: "按大学课程大纲与作业题型出题。" },
  { key: "custom", label: "自定义考试", subs: [], targetHint: "填写你的目标", formatNote: "从资料推断题型与评分方式。" },
];
const categoryOf = (key: string) => CATEGORIES.find((c) => c.key === key) ?? CATEGORIES[0]!;
const categoryLabel = (key: string) => categoryOf(key).label;
/** Profile card subtitle: bound account first, then target/date/PIN.
 * Exam category is intentionally not shown (Jeff removed it). */
const profileSubtitle = (p: {
  targetScore?: string; examDate?: string | null; hasPin?: boolean;
  email?: string | null; googleEmail?: string | null;
}, pinLabel = "已设 PIN") => [
  p.googleEmail ? `Google ${p.googleEmail}` : "",
  p.email ? `邮箱 ${p.email}` : "",
  p.targetScore ? `目标 ${p.targetScore}` : "",
  p.examDate ? `${p.examDate} 考试` : "",
  p.hasPin ? pinLabel : "",
].filter(Boolean).join(" · ");

const errMsg = (e: unknown) => (e instanceof Error && e.message ? e.message : "操作失败，请重试。");

/* The Space runs in a sandboxed iframe without allow-same-origin, so the page
   has an opaque origin: reading document.cookie or localStorage throws a
   SecurityError. All browser storage goes through this guarded wrapper, and
   Google Sign-In (whose script reads document.cookie and needs a registered
   page origin) is detected as unavailable instead of crashing. */
const safeStorage = {
  get(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch { /* sandboxed: session simply won't persist locally */ }
  },
  remove(key: string) {
    try { localStorage.removeItem(key); } catch { /* sandboxed */ }
  },
};

const GOOGLE_SANDBOX_NOTE =
  "Google 登录在当前页面环境中无法完成（浏览器拦截了 Google 登录脚本需要的 cookie，或当前域名还没有加入 Google Cloud 的 Authorized JavaScript origins）。请确认本站域名已加入该 OAuth Client 的 origins；在此之前可继续使用学习者档案 / PIN，你的数据不受影响。";

function googleLoginBlocked(): boolean {
  try {
    if (!window.origin || window.origin === "null") return true;
    void document.cookie;
    return false;
  } catch {
    return true;
  }
}

const googleErrMsg = (e: unknown) => {
  const msg = errMsg(e);
  return /cookie|sandbox|allow-same-origin|origin/i.test(msg) ? GOOGLE_SANDBOX_NOTE : msg;
};
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
const daysUntil = (dateStr: string) => {
  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
};


/** AceAgain logo: minimal red-gradient letter A (inline SVG,
 * transparent background, crisp at any size). */
function Logo({ size = 36, onDark = false }: { size?: number; onDark?: boolean }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-[22%] ${onDark ? "bg-white" : "bg-white ring-1 ring-[var(--border)]"}`}
      style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 100 100" width={size * 0.82} height={size * 0.82} role="img" aria-label="AceAgain">
        <defs>
          <linearGradient id="aceagain-a" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ff6a4d" />
            <stop offset="55%" stopColor="#e11d2e" />
            <stop offset="100%" stopColor="#991b1b" />
          </linearGradient>
        </defs>
        <path d="M27 85 L50 17 L73 85" fill="none" stroke="url(#aceagain-a)" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M37.5 63 H62.5" fill="none" stroke="url(#aceagain-a)" strokeWidth="11" strokeLinecap="round" />
      </svg>
    </span>
  );
}

function Spinner({ label }: { label: string }) {
  return <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{label}</span>;
}

function ErrorNote({ text }: { text: string }) {
  return <p role="alert" className="rounded-lg bg-[var(--coral-bg)] px-3 py-2 text-sm text-[var(--coral)]">{text}</p>;
}

export function App() {
  const qc = useQueryClient();
  const [view, setView] = useState<View>({ name: "home" });
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const dashboard = useQuery({ queryKey: ["dashboard"], queryFn: () => api.getDashboard({}) });
  const account = useQuery({ queryKey: ["account"], queryFn: () => api.getAccount({}) });
  const adminOverview = useQuery({
    queryKey: ["adminOverview"], queryFn: () => api.getAdminOverview({}),
    enabled: !!account.data?.isAdmin,
  });
  const [uiLang, setUiLang] = useState<UiLang>(() => initialLanguage());
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = safeStorage.get("uiTheme");
    if (saved === "light" || saved === "dark") return saved;
    return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    safeStorage.set("uiTheme", theme);
  }, [theme]);
  useEffect(() => {
    safeStorage.set("uiLanguage", uiLang);
    (window as unknown as { __uiLanguage?: string }).__uiLanguage = uiLang;
    document.documentElement.lang = uiLang;
    document.title = uiLang === "en"
      ? "AceAgain · Practice. Fix your misses. Ace it again."
      : "AceAgain · 错过的题，再 Ace 一次";
    let applying = false;
    const run = () => { if (applying) return; applying = true; applyLanguage(uiLang); applying = false; };
    run();
    const obs = new MutationObserver(() => run());
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "title", "aria-label"] });
    return () => obs.disconnect();
  }, [uiLang]);
  const toggleLang = () => {
    const next: UiLang = uiLang === "en" ? "zh-CN" : "en";
    setUiLang(next);
    const prof = account.data?.profiles.find((p) => p.id === account.data?.activeProfileId);
    if (prof && prof.language !== next) {
      api.updateProfile({
        id: prof.id, name: prof.name, color: prof.color,
        category: (prof.category as CategoryKey) ?? "school",
        targetScore: prof.targetScore ?? "", examDate: prof.examDate ?? null,
        language: next, privacy: { ...prof.privacy, defaultSharePermission: prof.privacy.defaultSharePermission as "view" | "copy" | "practice" },
      }).then(() => qc.invalidateQueries({ queryKey: ["account"] })).catch(() => {});
    }
  };
  const go = (v: View) => { setView(v); window.scrollTo({ top: 0 }); };
  const activeProfile = account.data?.profiles.find((p) => p.id === account.data?.activeProfileId) ?? null;
  const restoring = useRef(false);
  useEffect(() => {
    // Self-heal: if this browser still holds a sign-in token but the server
    // says guest (cookie identity changed / stale guest marker), restore the
    // session — it rebinds the profile to the current viewer and sets it
    // active. Runs whenever we land in guest mode with a token, not once.
    if (!account.data?.isGuest || restoring.current) return;
    const googleToken = safeStorage.get("googleSessionToken");
    const emailToken = safeStorage.get("emailSessionToken");
    if (!googleToken && !emailToken) return;
    restoring.current = true;
    void (async () => {
      const attempt = async (kind: "google" | "email", token: string) => {
        for (let i = 0; i < 2; i++) {
          try {
            if (kind === "google") await api.googleSession({ token });
            else await api.emailSession({ token });
            return true;
          } catch (e) {
            const msg = e instanceof Error ? e.message : "";
            if (/过期|不存在|解除/.test(msg)) {
              safeStorage.remove(kind === "google" ? "googleSessionToken" : "emailSessionToken");
              return false;
            }
            if (i === 0) await new Promise((r) => setTimeout(r, 800));
          }
        }
        return false;
      };
      let ok = false;
      if (googleToken) ok = await attempt("google", googleToken);
      if (!ok && emailToken) ok = await attempt("email", emailToken);
      restoring.current = false;
      if (ok) await qc.refetchQueries({ queryKey: ["account"] });
    })();
  }, [account.data?.isGuest, qc]);

  return (
    <ShareContext.Provider value={setShareTarget}>
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-4 pt-4">
        <button type="button" onClick={() => go({ name: "home" })} aria-label="AceAgain 首页" className="shrink-0">
          <Logo size={30} />
        </button>
        {/* data-no-translate + language-aware labels: the header identity must
            always reflect the account state (active profile vs guest), never
            a stale translation of the pre-login render. */}
        <button type="button" onClick={() => go({ name: "account" })} data-no-translate
          aria-label={activeProfile
            ? (uiLang === "en" ? `Me — current profile ${activeProfile.name}` : `我的，当前档案 ${activeProfile.name}`)
            : (uiLang === "en" ? "Me — guest mode, create or select a learner profile" : "我的，游客模式，创建或选择学习者档案")}
          className="flex min-w-0 items-center gap-2.5 rounded-full bg-[var(--surface)] py-1.5 pl-1.5 pr-4 text-left">
          <Avatar profile={activeProfile} size={34} guestInitial={uiLang === "en" ? "G" : "客"} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold leading-tight">
              {activeProfile ? activeProfile.name : (uiLang === "en" ? "Guest mode" : "游客模式")}
            </span>
            <span className="block truncate text-xs leading-tight text-[var(--dim)]">
              {activeProfile
                ? ([activeProfile.googleEmail ? `Google ${activeProfile.googleEmail}` : activeProfile.email ? (uiLang === "en" ? `Email ${activeProfile.email}` : `邮箱 ${activeProfile.email}`) : "",
                    activeProfile.targetScore ? (uiLang === "en" ? `Target ${activeProfile.targetScore}` : `目标 ${activeProfile.targetScore}`) : ""]
                    .filter(Boolean).join(" · ") || (uiLang === "en" ? "Learner profile" : "学习者档案"))
                : (uiLang === "en" ? "Tap to create a profile" : "点此创建档案")}
            </span>
          </span>
        </button>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} data-no-translate
            aria-label={theme === "dark" ? (uiLang === "en" ? "Switch to light background" : "切换到白色背景") : (uiLang === "en" ? "Switch to dark background" : "切换到深色背景")}
            className="inline-flex items-center rounded-full bg-[var(--surface)] px-3 py-2 text-sm font-semibold">
            {theme === "dark" ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
                <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5 5l1.6 1.6M17.4 17.4L19 19M19 5l-1.6 1.6M6.6 17.4L5 19" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M20.6 14.2A8.8 8.8 0 0 1 9.8 3.4a.7.7 0 0 0-.9-.9 10.2 10.2 0 1 0 12.6 12.6.7.7 0 0 0-.9-.9Z" />
              </svg>
            )}
          </button>
          <button type="button" onClick={toggleLang} data-no-translate
            aria-label={uiLang === "en" ? "切换到中文" : "Switch to English"}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-semibold">
            🌐 {uiLang === "en" ? "中文" : "English"}
          </button>
          {account.data?.isAdmin && (
            <button type="button" aria-label="管理员专区（反馈收件箱）"
              onClick={() => {
                go({ name: "account" });
                setTimeout(() => document.getElementById("admin-section")?.scrollIntoView({ behavior: "smooth", block: "start" }), 350);
              }}
              className="relative inline-flex items-center rounded-full bg-[var(--surface)] px-3 py-2 text-sm font-semibold">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M3 13.5V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7.5" />
                <path d="M3 13.5h5l1.5 2h5L16 13.5h5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4.5Z" />
              </svg>
              {(adminOverview.data?.feedbackUnread ?? 0) > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#c81e1e] px-1 text-[10px] font-bold leading-none text-white">
                  {adminOverview.data!.feedbackUnread > 99 ? "99+" : adminOverview.data!.feedbackUnread}
                </span>
              )}
            </button>
          )}
          {account.data?.isGuest && (
            <button type="button" aria-label="登录或注册"
              onClick={() => { go({ name: "account" }); setTimeout(() => document.getElementById("auth-card")?.scrollIntoView({ behavior: "smooth", block: "start" }), 350); }}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--on-accent)]">
              登录
            </button>
          )}
          <button type="button" onClick={() => go({ name: "account" })} aria-label="分享中心与学习小组"
            className="hidden items-center gap-1.5 rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-semibold sm:inline-flex">
            <Share2 className="h-4 w-4" aria-hidden />分享
          </button>
          <button type="button" onClick={() => go({ name: "account" })} aria-label="我的账号与档案"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-semibold">
            <User className="h-4 w-4" aria-hidden />我的
          </button>
        </div>
      </header>
      {account.data?.isGuest && view.name !== "account" && (
        <div className="mx-auto w-full max-w-3xl px-4">
          <p className="mt-3 rounded-lg bg-[var(--amber-bg)] px-3 py-2 text-sm text-[var(--amber)]" role="status">
            游客模式可先体验；保存数据前请先
            <button type="button" onClick={() => { go({ name: "account" }); setTimeout(() => document.getElementById("auth-card")?.scrollIntoView({ behavior: "smooth", block: "start" }), 350); }} className="font-bold underline">登录或创建档案</button>。
          </p>
        </div>
      )}
      <main key={view.name} className="anim-page mx-auto w-full max-w-3xl px-4 pb-32">
        {view.name === "home" && (
          <Home data={dashboard.data} loading={dashboard.isPending} error={dashboard.error ? errMsg(dashboard.error) : null}
            onRetry={() => dashboard.refetch()} go={go} />
        )}
        {view.name === "material" && <MaterialView key={`${view.id}-${view.tab ?? "guide"}`} id={view.id} initialTab={view.tab ?? "guide"} go={go} />}
        {view.name === "quiz" && <QuizRunner key={view.setId} setId={view.setId} go={go} />}
        {view.name === "mistakes" && <Mistakes go={go} />}
        {view.name === "audio" && <AudioView key={`${view.tab}-${view.materialId ?? 0}-${view.listeningId ?? 0}`} initialTab={view.tab} materialId={view.materialId} listeningId={view.listeningId} materials={dashboard.data?.materials ?? []} go={go} />}
        {view.name === "writing" && <WritingView key={view.materialId ?? 0} materialId={view.materialId} materials={dashboard.data?.materials ?? []} go={go} />}
        {view.name === "tutor" && <Tutor materials={dashboard.data?.materials ?? []} />}
        {view.name === "progress" && (
          <Progress data={dashboard.data} loading={dashboard.isPending} go={go} />
        )}
        {view.name === "account" && <AccountView go={go} />}
      </main>
      {shareTarget && (
        <ShareDialog target={shareTarget} account={account.data} go={go}
          onClose={() => setShareTarget(null)} />
      )}
      <footer className="mx-auto w-full max-w-3xl px-4 pb-28 text-center text-xs text-[var(--dim)]">
        <p><span data-no-translate className="font-semibold">AceAgain</span> · 错过的题，再 Ace 一次</p>
        <p className="mt-1.5 flex items-center justify-center gap-3">
          <a href="/privacy.html" className="underline">隐私政策</a>
          <a href="/terms.html" className="underline">服务条款</a>
        </p>
      </footer>
      <button type="button" onClick={() => setShowFeedback(true)} aria-label="反馈问题"
        className="anim-pop fixed bottom-24 right-4 z-30 inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--on-accent)] shadow-lg">
        <MessageSquare className="h-4 w-4" aria-hidden />反馈
      </button>
      {showFeedback && <FeedbackDialog page={view.name} onClose={() => setShowFeedback(false)} />}
      <nav aria-label="主导航" className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border)] bg-[var(--surface)] pb-safe">
        <div className="mx-auto grid max-w-3xl grid-cols-6">
          {([
            { name: "home" as const, label: "首页", Icon: BookOpen },
            { name: "audio" as const, label: "听口", Icon: Headphones },
            { name: "writing" as const, label: "写作", Icon: PenLine },
            { name: "mistakes" as const, label: "错题本", Icon: NotebookPen },
            { name: "tutor" as const, label: "AI 导师", Icon: MessageCircleQuestion },
            { name: "progress" as const, label: "进度", Icon: TrendingUp },
          ]).map(({ name, label, Icon }) => {
            const active = view.name === name || (name === "home" && (view.name === "material" || view.name === "quiz"));
            const badge = name === "mistakes" ? (dashboard.data?.stats.mistakeCount ?? 0)
              : name === "home" ? (dashboard.data?.stats.dueCardCount ?? 0) : 0;
            return (
              <button key={name} type="button" onClick={() => go(name === "audio" ? { name: "audio", tab: "listening" } : { name })} aria-current={active ? "page" : undefined}
                aria-label={badge > 0 ? `${label}，${name === "home" ? `${badge} 张卡片到期` : `${badge} 道待订正错题`}` : label}
                className={`relative flex flex-col items-center gap-0.5 py-2.5 text-xs transition-colors ${active ? "font-semibold text-[var(--text)]" : "text-[var(--dim)]"}`}>
                <Icon className="h-5 w-5" aria-hidden />{label}
                {badge > 0 && (
                  <span className="absolute right-[calc(50%-22px)] top-1 rounded-full bg-[var(--coral)] px-1.5 py-px text-[10px] font-bold leading-tight text-white">
                    {badge > 99 ? "99+" : badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
    </ShareContext.Provider>
  );
}

function CategoryPicker({ idPrefix, category, setCategory, subcategory, setSubcategory, targetScore, setTargetScore, examDate, setExamDate }: {
  idPrefix: string;
  category: CategoryKey; setCategory: (c: CategoryKey) => void;
  subcategory: string; setSubcategory: (v: string) => void;
  targetScore: string; setTargetScore: (v: string) => void;
  examDate: string; setExamDate: (v: string) => void;
}) {
  const cat = categoryOf(category);
  return (
    <div className="space-y-3">
      <div>
        <span className="text-sm font-medium" id={`${idPrefix}-cat-label`}>考试 / 学习类别</span>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-labelledby={`${idPrefix}-cat-label`}>
          {CATEGORIES.map((c) => (
            <button key={c.key} type="button" aria-pressed={category === c.key}
              onClick={() => { setCategory(c.key); setSubcategory(""); }}
              className={`rounded-full px-3 py-1.5 text-[13px] ${category === c.key ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
              {c.label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-[var(--dim)]">{cat.formatNote}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor={`${idPrefix}-sub`} className="text-sm font-medium">具体考试 / 科目 / 技能</label>
          <input id={`${idPrefix}-sub`} {...FIELDS.createMaterial.subcategory} value={subcategory}
            onChange={(e) => setSubcategory(e.target.value)} list={`${idPrefix}-sub-options`}
            placeholder={cat.subs[0] ? `例如：${cat.subs[0]}` : "填写具体考试或科目"}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
          <datalist id={`${idPrefix}-sub-options`}>{cat.subs.map((s) => <option key={s} value={s} />)}</datalist>
          {cat.subs.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {cat.subs.slice(0, 8).map((s) => (
                <button key={s} type="button" onClick={() => setSubcategory(s)} aria-pressed={subcategory === s}
                  className={`rounded-full px-2 py-0.5 text-xs ${subcategory === s ? "bg-[var(--teal-bg)] font-semibold text-[var(--teal)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>{s}</button>
              ))}
            </div>
          )}
        </div>
        <div>
          <label htmlFor={`${idPrefix}-target`} className="text-sm font-medium">目标分数（可选）</label>
          <input id={`${idPrefix}-target`} {...FIELDS.createMaterial.targetScore} value={targetScore}
            onChange={(e) => setTargetScore(e.target.value)} placeholder={cat.targetHint}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-date`} className="text-sm font-medium">考试日期（可选）</label>
          <input id={`${idPrefix}-date`} type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
        </div>
      </div>
    </div>
  );
}

/* ---------------- Home ---------------- */

function Home({ data, loading, error, onRetry, go }: {
  data?: Dashboard; loading: boolean; error: string | null; onRetry: () => void; go: (v: View) => void;
}) {
  const [showTopic, setShowTopic] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [subjectFilter, setSubjectFilter] = useState("全部");
  const [search, setSearch] = useState("");
  const [showAllCategories, setShowAllCategories] = useState(false);

  if (loading) return (
    <div className="pt-6" aria-label="加载中…">
      <div className="skeleton h-4 w-56" /><div className="skeleton mt-3 h-9 w-44" />
      <div className="skeleton mt-6 h-28 w-full" />
      <div className="mt-4 grid grid-cols-3 gap-3"><div className="skeleton h-24" /><div className="skeleton h-24" /><div className="skeleton h-24" /></div>
      <div className="skeleton mt-6 h-40 w-full" />
    </div>
  );
  if (error || !data) return (
    <div className="py-16 text-center">
      <p className="text-[var(--coral)]">{error ?? "加载失败"}</p>
      <button type="button" onClick={onRetry} className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 font-medium text-[var(--on-accent)]">重试</button>
    </div>
  );

  const inCategory = categoryFilter === "all" ? data.materials : data.materials.filter((m) => m.category === categoryFilter);
  const subjects = ["全部", ...Array.from(new Set(inCategory.map((m) => m.subcategory || m.subject)))];
  const q = search.trim().toLowerCase();
  const materials = inCategory.filter((m) =>
    (subjectFilter === "全部" || (m.subcategory || m.subject) === subjectFilter)
    && (!q || m.title.toLowerCase().includes(q) || m.subject.toLowerCase().includes(q)
      || m.subcategory.toLowerCase().includes(q) || categoryLabel(m.category).toLowerCase().includes(q)
      || m.level.toLowerCase().includes(q)));
  const catStats = new Map(data.categoryStats.map((c) => [c.category, c]));
  const orderedCategories = [...CATEGORIES].sort((a, b) =>
    (catStats.get(b.key)?.materialCount ?? 0) - (catStats.get(a.key)?.materialCount ?? 0));
  const visibleCategories = showAllCategories ? orderedCategories : orderedCategories.slice(0, 9);

  return (
    <div className="pt-6">
      <div className="anim-pop mb-7 overflow-hidden rounded-[var(--radius)] bg-gradient-to-br sm:mb-8 from-[#232946] via-[#5b2333] to-[#991b1b] px-5 py-5 text-white shadow-md">
        <div className="flex items-center gap-3">
          <Logo size={60} onDark />
          <p className="font-serif-cn text-3xl font-bold tracking-tight" data-no-translate>AceAgain</p>
        </div>
        <p className="mt-1 text-sm font-medium text-white/90">错过的题，再 Ace 一次</p>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-white/85">上传资料或输入主题，AI 生成复习指南、记忆卡片与练习题，陪你把考试复习到位。</p>
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white ring-1 ring-white/30">
          <Sparkles className="h-3.5 w-3.5" aria-hidden />免费使用 · 每人每天 20 次 AI 生成
        </p>
      </div>
      <h1 className="font-serif-cn text-3xl font-bold leading-tight">今天复习什么？</h1>

      {data.materials.length === 0 ? (
        <div className="mt-6">
          <ExamGoalCard data={data} />
          <div className="mt-4"><StartPanel materials={[]} go={go} /></div>
          <div className="mt-6 grid grid-cols-3 gap-3 text-center text-xs text-[var(--dim)]">
            {[{ Icon: Sparkles, t: "生成复习指南" }, { Icon: Layers, t: "间隔重复卡片" }, { Icon: Target, t: "练习与模拟考" }].map(({ Icon, t }) => (
              <div key={t} className="rounded-[var(--radius)] bg-[var(--surface)] p-3">
                <Icon className="mx-auto h-5 w-5 text-[var(--teal)]" aria-hidden /><p className="mt-1">{t}</p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="mt-6"><TodayPlan data={data} go={go} /></div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <button type="button" onClick={() => go({ name: "audio", tab: "listening" })} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 text-left">
              <Headphones className="h-6 w-6 text-[var(--teal)]" aria-hidden />
              <span className="mt-2 block font-bold">真实听力练习</span>
              <span className="mt-0.5 block text-sm text-[var(--dim)]">AI 生成对话/讲座并朗读播放，答题后看稿精听{data.audioStats.listeningAccuracy !== null ? ` · 正确率 ${data.audioStats.listeningAccuracy}%` : ""}</span>
            </button>
            <button type="button" onClick={() => go({ name: "audio", tab: "speaking" })} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 text-left">
              <Mic className="h-6 w-6 text-[var(--teal)]" aria-hidden />
              <span className="mt-2 block font-bold">口语录音评分</span>
              <span className="mt-0.5 block text-sm text-[var(--dim)]">托福/雅思/四六级口语模板，录音转写 + AI 反馈{data.audioStats.lastSpeakingScore ? ` · 最近 ${data.audioStats.lastSpeakingScore}` : ""}</span>
            </button>
            <button type="button" onClick={() => go({ name: "writing" })} className="col-span-2 rounded-[var(--radius)] bg-[var(--surface)] p-4 text-left sm:col-span-1">
              <PenLine className="h-6 w-6 text-[var(--teal)]" aria-hidden />
              <span className="mt-2 block font-bold">写作批改 Writing Studio</span>
              <span className="mt-0.5 block text-sm text-[var(--dim)]">雅思/托福/四六级/高考/AP 按真实评分标准逐句批注{data.writingStats.lastScoreLabel ? ` · 最近预估 ${data.writingStats.lastScoreLabel}` : data.writingStats.draftCount ? ` · ${data.writingStats.draftCount} 篇草稿待完成` : ""}</span>
            </button>
          </div>
          <div className="mt-4"><ExamGoalCard data={data} /></div>

          <section aria-label="按考试类别复习" className="mt-6">
            <div className="flex items-center justify-between">
              <h2 className="font-serif-cn text-xl font-bold">按考试类别复习</h2>
              <button type="button" onClick={() => setShowAllCategories((v) => !v)} aria-expanded={showAllCategories}
                className="text-sm font-medium text-[var(--teal)]">{showAllCategories ? "收起" : `全部 ${CATEGORIES.length} 类`}</button>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <button type="button" aria-pressed={categoryFilter === "all"}
                onClick={() => { setCategoryFilter("all"); setSubjectFilter("全部"); }}
                className={`rounded-[var(--radius)] p-3 text-left ${categoryFilter === "all" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)]"}`}>
                <span className="block text-sm font-bold">全部类别</span>
                <span className={`mt-0.5 block text-xs ${categoryFilter === "all" ? "opacity-80" : "text-[var(--dim)]"}`}>{data.materials.length} 份资料</span>
              </button>
              {visibleCategories.map((c) => {
                const st = catStats.get(c.key);
                const active = categoryFilter === c.key;
                return (
                  <button key={c.key} type="button" aria-pressed={active}
                    aria-label={`${c.label}，${st?.materialCount ?? 0} 份资料${st?.dueCardCount ? `，${st.dueCardCount} 张卡片到期` : ""}`}
                    onClick={() => { setCategoryFilter(active ? "all" : c.key); setSubjectFilter("全部"); }}
                    className={`rounded-[var(--radius)] p-3 text-left ${active ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)]"}`}>
                    <span className="block truncate text-sm font-bold">{c.label}</span>
                    <span className={`mt-0.5 block text-xs ${active ? "opacity-80" : "text-[var(--dim)]"}`}>
                      {st?.materialCount ? `${st.materialCount} 份资料` : "暂无资料"}
                      {st?.dueCardCount ? ` · ${st.dueCardCount} 张到期` : ""}
                      {st?.accuracy !== null && st?.accuracy !== undefined ? ` · 正确率 ${st.accuracy}%` : ""}
                    </span>
                  </button>
                );
              })}
            </div>
            {categoryFilter !== "all" && (
              <p className="mt-2 text-sm text-[var(--dim)]">
                正在看「{categoryLabel(categoryFilter)}」：{categoryOf(categoryFilter).formatNote}
              </p>
            )}
          </section>

          <dl className="mt-5 grid grid-cols-4 gap-2 text-center">
            {[
              { v: String(data.stats.materialCount), l: "资料" },
              { v: data.stats.accuracy === null ? "—" : `${data.stats.accuracy}%`, l: "总正确率" },
              { v: String(data.stats.dueCardCount), l: "今日到期卡片" },
              { v: `${data.stats.studyMinutes}′`, l: "学习时长" },
            ].map((s) => (
              <div key={s.l} className="rounded-[var(--radius)] bg-[var(--surface)] px-1 py-3">
                <dd className="text-lg font-bold">{s.v}</dd><dt className="text-xs text-[var(--dim)]">{s.l}</dt>
              </div>
            ))}
          </dl>

          <div className="mt-8 flex items-center justify-between">
            <h2 className="font-serif-cn text-xl font-bold">{categoryFilter === "all" ? "我的资料" : `${categoryLabel(categoryFilter)}资料`}</h2>
            <button type="button" onClick={() => setShowTopic((s) => !s)} aria-expanded={showTopic}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--teal)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]">
              <Sparkles className="h-4 w-4" aria-hidden />开始复习
            </button>
          </div>
          {showTopic && <div className="mt-4"><StartPanel materials={data.materials} go={go} initialCategory={categoryFilter === "all" ? "school" : (categoryFilter as CategoryKey)} /></div>}

          <div className="relative mt-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dim)]" aria-hidden />
            <label htmlFor="material-search" className="sr-only">搜索资料</label>
            <input id="material-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索标题、科目或年级…" className="w-full rounded-full border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-9 pr-4" />
          </div>
          {subjects.length > 2 && (
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="按科目筛选">
              {subjects.map((s) => (
                <button key={s} type="button" onClick={() => setSubjectFilter(s)} aria-pressed={subjectFilter === s}
                  className={`rounded-full px-3.5 py-1.5 text-sm ${subjectFilter === s ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface)] text-[var(--dim)]"}`}>{s}</button>
              ))}
            </div>
          )}

          <ul className="mt-4 space-y-3">
            {materials.map((m) => <MaterialCard key={m.id} m={m} go={go} />)}
          </ul>
          {materials.length === 0 && (
            <div className="mt-6 rounded-[var(--radius)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--dim)]">
              没有找到符合条件的资料。换个关键词，或清除筛选试试。
              <button type="button" onClick={() => { setSearch(""); setSubjectFilter("全部"); setCategoryFilter("all"); }}
                className="mt-3 block mx-auto rounded-full bg-[var(--surface2)] px-4 py-2 font-medium text-[var(--text)]">清除搜索与筛选</button>
            </div>
          )}

          {data.recentSets.length > 0 && (
            <>
              <h2 className="font-serif-cn mt-8 text-xl font-bold">最近的练习</h2>
              <ul className="mt-3 divide-y divide-[var(--border)] rounded-[var(--radius)] bg-[var(--surface)] px-4">
                {data.recentSets.slice(0, 6).map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => go({ name: "quiz", setId: s.id })} className="flex w-full items-center justify-between gap-3 py-3 text-left">
                      <span>
                        <span className="font-medium">{s.title}</span>
                        <span className="block text-xs text-[var(--dim)]">{categoryLabel(s.category)} · {s.subject} · {KIND_LABEL[s.kind] ?? s.kind} · {s.questionCount} 题 · {fmtDate(s.createdAt)}</span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold">
                        {s.answeredCount ? `${s.correctCount}/${s.answeredCount} 对` : "未作答"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

function TodayPlan({ data, go }: { data: Dashboard; go: (v: View) => void }) {
  const qc = useQueryClient();
  const [notice, setNotice] = useState("");
  const weak = data.weakTopics[0];
  const dueTop = data.dueByMaterial[0];
  const gen = useMutation({
    mutationFn: (kind: "weak_focus" | "mistake_retry") => api.generateQuestions({
      materialId: kind === "weak_focus" ? (weak?.materialId ?? null) : null,
      kind, count: 8, topic: "", difficulty: "混合", types: "mixed",
    }),
    onSuccess: ({ setId }) => { qc.invalidateQueries(); go({ name: "quiz", setId }); },
    onError: (e) => setNotice(errMsg(e)),
  });

  const tasks: { key: string; Icon: typeof Layers; title: string; desc: string; action: string; onClick: () => void; busy?: boolean }[] = [];
  if (dueTop) tasks.push({
    key: "cards", Icon: Layers,
    title: `复习 ${data.stats.dueCardCount} 张到期卡片`,
    desc: `先从《${dueTop.title}》开始，间隔重复帮你把记忆钉牢。`,
    action: "开始复习", onClick: () => go({ name: "material", id: dueTop.materialId, tab: "cards" }),
  });
  if (data.stats.mistakeCount > 0) tasks.push({
    key: "mistakes", Icon: NotebookPen,
    title: `订正 ${data.stats.mistakeCount} 道错题`,
    desc: "看讲解和错因，再练一组同类题确认掌握。",
    action: "去错题本", onClick: () => go({ name: "mistakes" }),
  });
  if (weak) tasks.push({
    key: "weak", Icon: Flame,
    title: `攻克薄弱点：${categoryLabel(weak.category)} · ${weak.subject} · ${weak.topic}`,
    desc: `已答 ${weak.total} 题，答错 ${weak.wrong} 题，正确率 ${weak.accuracy}%。`,
    action: gen.isPending ? "AI 出题中…" : "针对性练习", busy: gen.isPending,
    onClick: () => gen.mutate("weak_focus"),
  });
  tasks.push({
    key: "writing", Icon: PenLine,
    title: data.writingStats.count === 0
      ? (data.writingStats.draftCount > 0 ? `完成草稿并提交批改（${data.writingStats.draftCount} 篇草稿）` : "完成第一篇写作批改")
      : data.writingStats.topErrors[0]
        ? `写作专项：攻克高频错误「${data.writingStats.topErrors[0].tag}」`
        : "写一篇作文并按评分标准批改",
    desc: data.writingStats.count === 0
      ? "选雅思/托福/四六级/高考/AP 模板，AI 出题或粘贴自己的作文，逐句批注 + 分项预估分。"
      : `已批改 ${data.writingStats.count} 篇，最近预估 ${data.writingStats.lastScoreLabel || "—"}${data.writingStats.weakDimensions[0] ? `；最弱维度 ${data.writingStats.weakDimensions[0].name}` : ""}。写第二稿对比进步。`,
    action: "去写作", onClick: () => go({ name: "writing" }),
  });
  tasks.push({
    key: "audio", Icon: Headphones,
    title: data.audioStats.speakingCount === 0 ? "完成一次口语录音练习" : "听力 + 口语各练一段",
    desc: data.audioStats.speakingCount === 0
      ? "选托福/雅思/四六级口语模板，录音后 AI 给预估分与逐句纠正。"
      : `已练口语 ${data.audioStats.speakingCount} 次${data.audioStats.lastSpeakingScore ? `，最近${data.audioStats.lastSpeakingScore}` : ""}；听力正确率 ${data.audioStats.listeningAccuracy === null ? "暂无" : `${data.audioStats.listeningAccuracy}%`}。`,
    action: "去听口", onClick: () => go({ name: "audio", tab: data.audioStats.speakingCount === 0 ? "speaking" : "listening" }),
  });
  if (tasks.length === 0) {
    const latest = data.materials[0];
    tasks.push({
      key: "next", Icon: Target,
      title: latest ? `继续复习《${latest.title}》` : "添加第一份资料",
      desc: latest ? "生成一组练习题检测掌握情况，系统会据此安排后续复习。" : "上传笔记或教材，开始你的复习闭环。",
      action: latest ? "去练习" : "添加资料",
      onClick: () => latest && go({ name: "material", id: latest.id, tab: "practice" }),
    });
  }

  return (
    <section aria-label="今日复习计划" className="mt-6 rounded-[var(--radius)] bg-[var(--accent)] p-5 text-[var(--on-accent)]">
      <p className="flex items-center gap-1.5 text-sm opacity-80"><ListChecks className="h-4 w-4" aria-hidden />今日复习计划 · 下一步推荐</p>
      <ol className="mt-3 space-y-3">
        {tasks.map((t, i) => (
          <li key={t.key} className="flex items-center gap-3 rounded-xl bg-white/10 p-3.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15" aria-hidden>
              <t.Icon className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold leading-snug">{i + 1}. {t.title}</span>
              <span className="mt-0.5 block text-sm opacity-80">{t.desc}</span>
            </span>
            <button type="button" disabled={t.busy} onClick={t.onClick}
              className="shrink-0 rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--text)] disabled:opacity-60">
              {t.busy ? <Spinner label="出题中…" /> : t.action}
            </button>
          </li>
        ))}
      </ol>
      {notice && <p role="alert" className="mt-3 text-sm">{notice}</p>}
    </section>
  );
}

function ExamGoalCard({ data }: { data: Dashboard }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [subject, setSubject] = useState("");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => api.setExamGoal({ title: title.trim(), date, subject: subject.trim() }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["dashboard"] }); setEditing(false); setError(""); },
    onError: (e) => setError(errMsg(e)),
  });
  const clear = useMutation({
    mutationFn: () => api.clearExamGoal({}),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["dashboard"] }); setEditing(false); },
    onError: (e) => setError(errMsg(e)),
  });
  const goal = data.examGoal;
  const startEdit = () => {
    setTitle(goal?.title ?? ""); setDate(goal?.date ?? ""); setSubject(goal?.subject ?? "");
    setError(""); setEditing(true);
  };
  const submit = () => {
    if (!title.trim()) { setError("请填写考试名称，例如「期末考试」。"); return; }
    if (!date) { setError("请选择考试日期。"); return; }
    save.mutate();
  };

  if (!editing && goal) {
    const days = daysUntil(goal.date);
    return (
      <section aria-label="考试倒计时" className="flex items-center gap-4 rounded-[var(--radius)] bg-[var(--surface)] p-4">
        <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-[var(--amber-bg)] text-[var(--amber)]">
          <span className="text-lg font-bold leading-none">{days >= 0 ? days : "—"}</span>
          <span className="text-[10px]">{days > 0 ? "天后" : days === 0 ? "就是今天" : "已过"}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-serif-cn font-bold">{goal.title}{goal.subject ? ` · ${goal.subject}` : ""}</p>
          <p className="text-sm text-[var(--dim)]">
            {goal.date}{days > 0 ? `，还有 ${days} 天。今日计划会优先到期卡片、错题和薄弱点。` : days === 0 ? "，就是今天，放松心态，快速过一遍错题。" : "，考试日期已过，可以设置下一个目标。"}
          </p>
        </div>
        <button type="button" onClick={startEdit} aria-label="修改考试目标"
          className="shrink-0 rounded-full bg-[var(--surface2)] p-2.5 text-[var(--dim)]"><Pencil className="h-4 w-4" aria-hidden /></button>
      </section>
    );
  }
  if (!editing) {
    return (
      <button type="button" onClick={startEdit}
        className="flex w-full items-center gap-3 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface)] p-4 text-left">
        <CalendarDays className="h-6 w-6 shrink-0 text-[var(--amber)]" aria-hidden />
        <span>
          <span className="block font-semibold">设置考试日期</span>
          <span className="block text-sm text-[var(--dim)]">显示倒计时，并让今日计划更有针对性。</span>
        </span>
      </button>
    );
  }
  return (
    <section aria-label="设置考试目标" className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
      <h2 className="font-serif-cn flex items-center gap-2 font-bold"><CalendarDays className="h-5 w-5 text-[var(--amber)]" aria-hidden />考试目标</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="goal-title" className="text-sm font-medium">考试名称</label>
          <input id="goal-title" {...FIELDS.setExamGoal.title} value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：期末考试" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
        </div>
        <div>
          <label htmlFor="goal-date" className="text-sm font-medium">考试日期</label>
          <input id="goal-date" type="date" value={date} onChange={(e) => setDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
        </div>
        <div>
          <label htmlFor="goal-subject" className="text-sm font-medium">科目（可选）</label>
          <input id="goal-subject" {...FIELDS.setExamGoal.subject} value={subject} onChange={(e) => setSubject(e.target.value)}
            placeholder="例如：生物" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
        </div>
      </div>
      {error && <div className="mt-3"><ErrorNote text={error} /></div>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={save.isPending} onClick={submit}
          className="rounded-full bg-[var(--accent)] px-5 py-2 font-semibold text-[var(--on-accent)] disabled:opacity-60">
          {save.isPending ? <Spinner label="保存中…" /> : "保存目标"}
        </button>
        <button type="button" onClick={() => setEditing(false)} className="rounded-full bg-[var(--surface2)] px-5 py-2 font-medium">取消</button>
        {goal && (
          <button type="button" disabled={clear.isPending} onClick={() => clear.mutate()}
            className="rounded-full px-4 py-2 font-medium text-[var(--coral)] disabled:opacity-60">清除目标</button>
        )}
      </div>
    </section>
  );
}

function MaterialCard({ m, go }: { m: MaterialItem; go: (v: View) => void }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [title, setTitle] = useState(m.title);
  const [category, setCategory] = useState<CategoryKey>((m.category as CategoryKey) || "school");
  const [subcategory, setSubcategory] = useState(m.subcategory);
  const [targetScore, setTargetScore] = useState(m.targetScore);
  const [examDate, setExamDate] = useState(m.examDate ?? "");
  const [subject, setSubject] = useState(m.subject);
  const [level, setLevel] = useState(m.level);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => api.updateMaterial({
      id: m.id, title: title.trim(), category, subcategory: subcategory.trim(),
      targetScore: targetScore.trim(), examDate: examDate || null,
      subject: (subcategory.trim() || subject.trim() || categoryLabel(category)).slice(0, 40), level: level.trim(),
    }),
    onSuccess: () => { qc.invalidateQueries(); setMode("view"); setError(""); },
    onError: (e) => setError(errMsg(e)),
  });
  const del = useMutation({
    mutationFn: () => api.deleteMaterial({ id: m.id }),
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => setError(errMsg(e)),
  });

  if (mode === "edit") {
    return (
      <li className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
        <div className="grid gap-3">
          <div>
            <label htmlFor={`edit-title-${m.id}`} className="text-sm font-medium">标题</label>
            <input id={`edit-title-${m.id}`} {...FIELDS.updateMaterial.title} value={title} onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
          </div>
          <CategoryPicker idPrefix={`edit-${m.id}`} category={category} setCategory={setCategory}
            subcategory={subcategory} setSubcategory={setSubcategory}
            targetScore={targetScore} setTargetScore={setTargetScore}
            examDate={examDate} setExamDate={setExamDate} />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`edit-subject-${m.id}`} className="text-sm font-medium">科目</label>
              <input id={`edit-subject-${m.id}`} {...FIELDS.updateMaterial.subject} value={subject} onChange={(e) => setSubject(e.target.value)}
                list="subject-options" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
              <datalist id="subject-options">{SUBJECTS.map((s) => <option key={s} value={s} />)}</datalist>
            </div>
            <div>
              <label htmlFor={`edit-level-${m.id}`} className="text-sm font-medium">年级 / 考试</label>
              <input id={`edit-level-${m.id}`} {...FIELDS.updateMaterial.level} value={level} onChange={(e) => setLevel(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
            </div>
          </div>
          {error && <ErrorNote text={error} />}
          <div className="flex gap-2">
            <button type="button" disabled={save.isPending || !title.trim() || !subject.trim()} onClick={() => save.mutate()}
              className="rounded-full bg-[var(--accent)] px-5 py-2 font-semibold text-[var(--on-accent)] disabled:opacity-50">
              {save.isPending ? <Spinner label="保存中…" /> : "保存"}
            </button>
            <button type="button" onClick={() => { setMode("view"); setTitle(m.title); setCategory((m.category as CategoryKey) || "school"); setSubcategory(m.subcategory); setTargetScore(m.targetScore); setExamDate(m.examDate ?? ""); setSubject(m.subject); setLevel(m.level); }}
              className="rounded-full bg-[var(--surface2)] px-5 py-2 font-medium">取消</button>
          </div>
        </div>
      </li>
    );
  }

  return (
    <li className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
      <div className="flex items-start gap-2">
        <button type="button" onClick={() => go({ name: "material", id: m.id })} className="min-w-0 flex-1 text-left"
          aria-label={`打开资料《${m.title}》`}>
          <span className="font-serif-cn block text-lg font-bold leading-snug">{m.title}</span>
          <span className="mt-1 block text-sm text-[var(--dim)]">
            {categoryLabel(m.category)}{m.subcategory ? ` · ${m.subcategory}` : m.subject ? ` · ${m.subject}` : ""}
            {m.level ? ` · ${m.level}` : ""} · {fmtDate(m.createdAt)}
            {m.targetScore ? ` · 目标 ${m.targetScore}` : ""}
            {m.examDate ? ` · ${m.examDate} 考试（${daysUntil(m.examDate) >= 0 ? `还有 ${daysUntil(m.examDate)} 天` : "已过"}）` : ""}
          </span>
          <span className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <span className="rounded-full bg-[var(--amber-bg)] px-2 py-0.5 font-semibold text-[var(--amber)]">{categoryLabel(m.category)}</span>
            <span className="rounded-full bg-[var(--teal-bg)] px-2 py-0.5 text-[var(--teal)]">{m.guideCount ? "已有复习指南" : "未生成指南"}</span>
            <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[var(--dim)]">{m.cardCount} 张卡片</span>
            {m.dueCardCount > 0 && <span className="rounded-full bg-[var(--amber-bg)] px-2 py-0.5 font-semibold text-[var(--amber)]">{m.dueCardCount} 张到期</span>}
            <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[var(--dim)]">{m.setCount} 套题</span>
          </span>
        </button>
        <div className="flex shrink-0 gap-1">
          <button type="button" aria-label={`编辑《${m.title}》`} onClick={() => setMode("edit")}
            className="rounded-full p-2 text-[var(--dim)] hover:bg-[var(--surface2)]"><Pencil className="h-4 w-4" aria-hidden /></button>
          <button type="button" aria-label={`删除《${m.title}》`} onClick={() => setMode("delete")}
            className="rounded-full p-2 text-[var(--dim)] hover:bg-[var(--coral-bg)] hover:text-[var(--coral)]"><Trash2 className="h-4 w-4" aria-hidden /></button>
        </div>
      </div>
      {mode === "delete" && (
        <div className="mt-3 rounded-lg bg-[var(--coral-bg)] p-3" role="alertdialog" aria-label="确认删除资料">
          <p className="text-sm text-[var(--coral)]">删除《{m.title}》及其指南、卡片和题目？此操作不可恢复。</p>
          {error && <div className="mt-2"><ErrorNote text={error} /></div>}
          <div className="mt-2.5 flex gap-2">
            <button type="button" disabled={del.isPending} onClick={() => del.mutate()}
              className="rounded-full bg-[var(--coral)] px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-60">
              {del.isPending ? "删除中…" : "确认删除"}
            </button>
            <button type="button" onClick={() => setMode("view")} className="rounded-full bg-[var(--surface)] px-4 py-1.5 text-sm font-medium">取消</button>
          </div>
        </div>
      )}
    </li>
  );
}

/* ---------------- Upload ---------------- */

async function encodeFile(file: File): Promise<string> {
  return (await fileToBase64(file)).dataBase64;
}

type UploadStage = "idle" | "reading" | "saving" | "generating" | "done" | "error";
const STAGE_LABEL: Record<Exclude<UploadStage, "idle" | "error">, string> = {
  reading: "读取文件内容", saving: "保存资料", generating: "AI 生成复习指南与卡片", done: "完成",
};



/** Unified start-review entry (Jeff's design): ONE form, everything optional.
 * Topic, question count, existing material and upload/paste all live in the
 * same form — material is optional, no upload needed to generate — with a
 * chatbox below where the student just says what they want. */
function StartPanel({ materials, go, initialCategory = "school" }: {
  materials: MaterialItem[]; go: (v: View) => void; initialCategory?: CategoryKey;
}) {
  const qc = useQueryClient();
  const [category, setCategory] = useState<CategoryKey>(initialCategory);
  const [subcategory, setSubcategory] = useState("");
  const [topic, setTopic] = useState("");
  const [selectedUnits, setSelectedUnits] = useState<string[]>([]);
  const [difficulty, setDifficulty] = useState<"混合" | "基础" | "中等" | "挑战">("混合");
  const [questionCount, setQuestionCount] = useState<string>("auto");
  const [customQuestionCount, setCustomQuestionCount] = useState<string>("10");
  const [existingId, setExistingId] = useState<string>("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [forceRegenerate, setForceRegenerate] = useState(false);
  const quota = useQuery({ queryKey: ["aiQuota"], queryFn: () => api.getAiQuota({}) });
  const [error, setError] = useState("");
  const [stageNote, setStageNote] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const cat = categoryOf(category);
  const units = unitsFor(category, subcategory.trim());

  const acceptFile = (f: File | null) => { setFile(f); setError(""); };
  const onDrop = (e: DragEvent) => {
    e.preventDefault(); setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) acceptFile(f);
    else setError("没有读到拖入的文件，请点按选择文件。");
  };

  const submit = useMutation({
    mutationFn: async () => {
      const hasAny = prompt.trim() || topic.trim() || selectedUnits.length > 0
        || existingId || text.trim().length >= 20 || file;
      if (!hasAny) {
        throw new Error("至少填一项再生成：复习主题、已有资料、上传/粘贴资料，或在下方直接说你想复习什么。");
      }
      if (file && file.size > 25 * 1024 * 1024) throw new Error("文件太大了（上限 25MB），请压缩或拆分后再传。");
      let sourceText = text.trim();
      let payload: { dataBase64: string; mimeType: string; name: string } | null = null;
      if (file) {
        const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
        const isImage = file.type === "image/jpeg" || file.type === "image/png";
        const isText = file.type.startsWith("text/") || /\.(txt|md)$/i.test(file.name);
        if (isText) {
          setStageNote("正在读取文本文件…");
          sourceText = [sourceText, (await file.text()).trim()].filter(Boolean).join("\n\n");
        } else if (isPdf) {
          setStageNote("正在上传 PDF 并提取文字…");
          payload = { dataBase64: await encodeFile(file), mimeType: "application/pdf", name: file.name };
        } else if (isImage) {
          setStageNote("AI 正在识别照片中的文字…");
          payload = { dataBase64: await encodeFile(file), mimeType: file.type, name: file.name };
        } else {
          throw new Error("暂不支持这种文件格式。请上传 PDF、JPG/PNG 照片或 TXT/MD 文本。");
        }
      }
      setStageNote("AI 正在理解你的需求并生成…");
      return api.startReview({
        prompt: prompt.trim(), topic: topic.trim(), units: selectedUnits,
        category, subcategory: subcategory.trim(), difficulty,
        questionCount: questionCount === "auto" ? null : questionCount === "custom" ? Math.min(30, Math.max(1, Math.round(Number(customQuestionCount)) || 10)) : Number(questionCount),
        existingMaterialId: existingId ? Number(existingId) : null,
        title: "", sourceText, file: payload, forceRegenerate,
      });
    },
    onSuccess: (r) => { qc.invalidateQueries(); go({ name: "material", id: r.id, tab: r.tab }); },
    onError: (e) => { setError(errMsg(e)); setStageNote(""); },
  });
  const busy = submit.isPending;
  const examples = [
    "帮我复习 AP Bio 光合作用，出 10 道题",
    "根据我上传的笔记做卡片",
    "CET-4 高频词汇，只做卡片",
  ];

  return (
    <section aria-label="开始复习" className="anim-pop rounded-[var(--radius)] bg-[var(--surface)] p-5">
      <h2 className="font-serif-cn flex items-center gap-2 text-lg font-bold">
        <Sparkles className="h-5 w-5 text-[var(--teal)]" aria-hidden />开始复习
      </h2>
      <p className="mt-1 text-sm text-[var(--dim)]">下面每一项都是可选的，填任意一项就能生成。没有资料也可以，AI 会按主题或你的描述直接生成复习指南、卡片与练习。</p>

      <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); setError(""); submit.mutate(); }}>
        <div>
          <span className="text-sm font-medium">考试 / 学习类别</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="考试 / 学习类别">
            {CATEGORIES.map((c) => (
              <button key={c.key} type="button" aria-pressed={category === c.key}
                onClick={() => { setCategory(c.key); setSubcategory(""); setSelectedUnits([]); }}
                className={`rounded-full px-3 py-1.5 text-[13px] ${category === c.key ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="start-sub" className="text-sm font-medium">具体考试 / 科目 / 技能（可选）</label>
            <input id="start-sub" value={subcategory} onChange={(e) => { setSubcategory(e.target.value); setSelectedUnits([]); }}
              list="start-sub-options" placeholder={cat.subs[0] ? `例如：${cat.subs[0]}` : "填写具体考试或科目"}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
            <datalist id="start-sub-options">{cat.subs.map((x) => <option key={x} value={x} />)}</datalist>
          </div>
          <div>
            <label htmlFor="start-topic" className="text-sm font-medium">复习主题（可选）</label>
            <input id="start-topic" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={80}
              placeholder="例如：光合作用 / 高频词汇 / 二次函数"
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
          </div>
        </div>

        {units.length > 0 && (
          <div>
            <span className="text-sm font-medium">按官方单元选范围（可选，可多选）</span>
            <p className="mt-0.5 text-xs text-[var(--dim)]">单元依据官方大纲（如 College Board CED）；勾选后只按所选单元生成，也可以再补一个具体主题。</p>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="官方单元">
              {units.map((unit, i) => {
                const label = `${i + 1}. ${unit.zh}`;
                const active = selectedUnits.includes(label);
                return (
                  <button key={label} type="button" aria-pressed={active} data-unit-en={`${i + 1}. ${unit.en}`}
                    onClick={() => setSelectedUnits((prev) => active ? prev.filter((x) => x !== label) : [...prev, label])}
                    className={`rounded-full px-3 py-1.5 text-[13px] ${active ? "bg-[var(--teal)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                    {label}
                  </button>
                );
              })}
            </div>
            {selectedUnits.length > 0 && <p className="mt-1.5 text-xs text-[var(--teal)]">已选 {selectedUnits.length} 个单元</p>}
          </div>
        )}

        {materials.length > 0 && (
          <div>
            <label htmlFor="start-existing" className="text-sm font-medium">已有资料（可选）</label>
            <select id="start-existing" value={existingId} onChange={(e) => setExistingId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
              <option value="">不选已有资料</option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>{categoryLabel(m.category)} · {m.subcategory || m.subject} · {m.title}</option>
              ))}
            </select>
            <p className="mt-1 text-xs text-[var(--dim)]">共 {materials.length} 份资料可选；只选资料、不填其他项时直接打开它，不消耗 AI。</p>
          </div>
        )}

        <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg)] p-3">
          <span className="text-sm font-medium">上传 / 粘贴资料（可选）</span>
          <p className="mt-0.5 text-xs text-[var(--dim)]">不需要资料也可以生成。上传 PDF、笔记照片或粘贴文字，AI 会结合你的资料出指南、卡片和练习。</p>
          <input ref={fileRef} type="file" accept=".pdf,.txt,.md,image/jpeg,image/png"
            onChange={(e: ChangeEvent<HTMLInputElement>) => acceptFile(e.target.files?.[0] ?? null)}
            aria-label="选择学习资料文件" className="sr-only" />
          <button type="button" onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)} onDrop={onDrop}
            aria-label={file ? `已选择文件 ${file.name}，点按更换，或把新文件拖到这里` : "选择或拖入 PDF、笔记照片或文本文件"}
            className={`mt-2 flex w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-3 py-4 text-sm transition-colors ${
              dragOver ? "border-[var(--teal)] bg-[var(--teal-bg)] text-[var(--teal)]" : "border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"}`}>
            <FileText className="h-6 w-6" aria-hidden />
            <span className="font-medium text-[var(--text)]">{file ? file.name : dragOver ? "松开即可添加" : "把文件拖到这里，或点按选择"}</span>
            <span className="text-xs">{file ? `${(file.size / 1024).toFixed(0)} KB · 点按可更换` : "PDF / JPG / PNG / TXT / MD，最大 25MB"}</span>
          </button>
          {file && (
            <button type="button" onClick={() => acceptFile(null)} className="mt-1 inline-flex items-center gap-1 text-sm text-[var(--coral)]">
              <X className="h-4 w-4" aria-hidden />移除文件
            </button>
          )}
          <label htmlFor="start-text" className="mt-3 block text-sm font-medium">或粘贴资料文字（可选）</label>
          <textarea id="start-text" value={text} onChange={(e) => setText(e.target.value)} rows={4}
            placeholder="把课堂笔记、教材段落或复习提纲粘贴到这里…"
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5" />
          <p className="mt-1 text-right text-xs text-[var(--dim)]">{text.trim().length} 字</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="start-count" className="text-sm font-medium">附带练习题量（可选）</label>
            <select id="start-count" value={questionCount} onChange={(e) => setQuestionCount(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
              <option value="auto">自动（按你的描述决定）</option>
              <option value={0}>不要练习题</option>
              <option value={5}>5 题</option>
              <option value={10}>10 题</option>
              <option value={15}>15 题</option>
              <option value={20}>20 题</option>
              <option value="custom">自定义…</option>
            </select>
            {questionCount === "custom" && (
              <input type="number" min={1} max={30} inputMode="numeric" aria-label="自定义练习题量（1–30）"
                value={customQuestionCount} placeholder="输入题量（1–30）"
                onChange={(e) => setCustomQuestionCount(e.target.value)}
                className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
            )}
          </div>
          <div>
            <label htmlFor="start-diff" className="text-sm font-medium">难度（可选）</label>
            <select id="start-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
              <option value="混合">混合</option><option value="基础">基础</option>
              <option value="中等">中等</option><option value="挑战">挑战</option>
            </select>
          </div>
        </div>

        <div className="rounded-lg bg-[var(--teal-bg)] p-3">
          <label htmlFor="start-chat" className="flex items-center gap-1.5 text-sm font-semibold">
            <MessageSquare className="h-4 w-4 text-[var(--teal)]" aria-hidden />直接说你想干嘛
          </label>
          <textarea id="start-chat" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} maxLength={500}
            placeholder="例如：帮我复习 AP Bio 光合作用，出 10 道题"
            className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5" />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {examples.map((ex) => (
              <button key={ex} type="button" onClick={() => setPrompt(ex)}
                className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-[13px] text-[var(--dim)]">
                {ex}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-[var(--dim)]">不用填上面的表单也可以，只在这里说一句就行；AI 会自己理解主题、题量和要指南、卡片还是练习。</p>
        </div>

        {error && <ErrorNote text={error} />}
        <button type="submit" disabled={busy}
          className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
          {busy ? <Spinner label={stageNote || "AI 正在生成…"} /> : "生成复习"}
        </button>
        <label className="flex items-center gap-2 text-xs text-[var(--dim)]">
          <input type="checkbox" checked={forceRegenerate} onChange={(e) => setForceRegenerate(e.target.checked)} />
          强制重新生成（不使用热门主题缓存，消耗 AI 额度）
        </label>
        <p className="text-xs text-[var(--dim)]">
          免费使用 · 每人每天 20 次 AI 生成
          {quota.data ? (quota.data.unlimited
            ? " · 管理员不限次"
            : ` · 今日已用 ${quota.data.used} 次，剩余 ${quota.data.remaining} 次`) : ""}
          。额度用完后当天 AI 生成不可用，次日自动恢复；热门主题可能直接复用缓存、不消耗额度。AI 生成内容仅供参考，请与教材和老师要求核对。保存需要学习者档案，游客请先在「我的」创建档案。
        </p>
      </form>
    </section>
  );
}

/* ---------------- Material detail ---------------- */

function MaterialView({ id, initialTab, go }: { id: number; initialTab: MaterialTab; go: (v: View) => void }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<MaterialTab>(initialTab);
  const [notice, setNotice] = useState("");
  const detail = useQuery({ queryKey: ["material", id], queryFn: () => api.getMaterial({ id }) });
  const genGuide = useMutation({
    mutationFn: (replaceCards: boolean) => api.generateGuide({ materialId: id, replaceCards }),
    onSuccess: () => { qc.invalidateQueries(); setNotice(""); },
    onError: (e) => setNotice(errMsg(e)),
  });
  const del = useMutation({
    mutationFn: () => api.deleteMaterial({ id }),
    onSuccess: () => { qc.invalidateQueries(); go({ name: "home" }); },
    onError: (e) => setNotice(errMsg(e)),
  });
  const [confirmDel, setConfirmDel] = useState(false);

  if (detail.isPending) return <p className="py-16 text-center text-[var(--dim)]"><Spinner label="加载资料…" /></p>;
  if (detail.error || !detail.data) return (
    <div className="py-16 text-center">
      <p className="text-[var(--coral)]">{detail.error ? errMsg(detail.error) : "加载失败"}</p>
      <button type="button" onClick={() => go({ name: "home" })} className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 font-medium text-[var(--on-accent)]">返回首页</button>
    </div>
  );
  const d: MaterialDetail = detail.data;
  const m = d.material;
  const dueCount = d.flashcards.filter((c) => c.due).length;

  return (
    <div className="pt-5">
      <button type="button" onClick={() => go({ name: "home" })} className="inline-flex items-center gap-1 text-sm text-[var(--dim)]">
        <ChevronLeft className="h-4 w-4" aria-hidden />我的资料
      </button>
      <h1 className="font-serif-cn mt-2 text-2xl font-bold leading-snug">{m.title}</h1>
      <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-[var(--dim)]">
        <span className="rounded-full bg-[var(--amber-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--amber)]">{categoryLabel(m.category)}</span>
        <span>{m.subcategory || m.subject}{m.level ? ` · ${m.level}` : ""} · {fmtDate(m.createdAt)}添加
        {m.targetScore ? ` · 目标 ${m.targetScore}` : ""}
        {m.examDate ? ` · ${m.examDate} 考试（${daysUntil(m.examDate) >= 0 ? `还有 ${daysUntil(m.examDate)} 天` : "已过"}）` : ""}</span>
      </p>
      {notice && <div className="mt-3"><ErrorNote text={notice} /></div>}
      <div className="mt-3 flex flex-wrap gap-2">
        <ShareButton target={{ kind: "material", refId: m.id, title: m.title }} label="分享资料" />
        {d.guide && <ShareButton target={{ kind: "guide", refId: m.id, title: m.title }} label="分享指南" />}
        {d.flashcards.length > 0 && <ShareButton target={{ kind: "cards", refId: m.id, title: m.title }} label="分享卡片组" />}
      </div>

      <div className="mt-5 grid grid-cols-4 gap-1 rounded-full bg-[var(--surface2)] p-1" role="tablist" aria-label="资料学习模式">
        {([["guide", "复习指南"], ["cards", `卡片 ${d.flashcards.length}${dueCount ? ` · ${dueCount}到期` : ""}`], ["practice", "练习考试"], ["source", "原文"]] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`rounded-full px-1 py-2 text-[13px] leading-tight ${tab === key ? "bg-[var(--surface)] font-semibold shadow-sm" : "text-[var(--dim)]"}`}>{label}</button>
        ))}
      </div>

      {tab === "guide" && (
        <div className="mt-5">
          {!d.guide ? (
            <div className="rounded-[var(--radius)] bg-[var(--surface)] p-6 text-center">
              <Sparkles className="mx-auto h-8 w-8 text-[var(--teal)]" aria-hidden />
              <p className="mt-2 font-medium">还没有复习指南</p>
              <p className="mt-1 text-sm text-[var(--dim)]">AI 会根据这份资料整理知识点、关键术语和记忆卡片。</p>
              <button type="button" disabled={genGuide.isPending} onClick={() => genGuide.mutate(false)}
                className="mt-4 rounded-full bg-[var(--accent)] px-6 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-60">
                {genGuide.isPending ? <Spinner label="AI 生成中…" /> : "生成复习指南与卡片"}
              </button>
            </div>
          ) : (
            <>
              <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5">
                <h2 className="font-serif-cn text-lg font-bold">总览</h2>
                <p className="mt-2 leading-relaxed">{d.guide.summary}</p>
              </section>
              {d.guide.sections.map((s, i) => (
                <section key={i} className="mt-4 rounded-[var(--radius)] bg-[var(--surface)] p-5">
                  <h3 className="font-serif-cn text-lg font-bold">{i + 1}. {s.heading}</h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed">
                    {s.points.map((p, j) => <li key={j}>{p}</li>)}
                  </ul>
                  {s.example && (
                    <p className="mt-3 rounded-lg bg-[var(--amber-bg)] px-3 py-2 text-sm leading-relaxed">
                      <span className="font-semibold text-[var(--amber)]">例子 · </span>{s.example}
                    </p>
                  )}
                </section>
              ))}
              {d.guide.keyTerms.length > 0 && (
                <section className="mt-4 rounded-[var(--radius)] bg-[var(--surface)] p-5">
                  <h3 className="font-serif-cn text-lg font-bold">关键术语与公式</h3>
                  <dl className="mt-2 divide-y divide-[var(--border)]">
                    {d.guide.keyTerms.map((t, i) => (
                      <div key={i} className="py-2.5">
                        <dt className="font-semibold">{t.term}</dt>
                        <dd className="mt-0.5 text-sm leading-relaxed text-[var(--dim)]">{t.definition}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
              <button type="button" disabled={genGuide.isPending} onClick={() => genGuide.mutate(true)}
                className="mt-5 inline-flex items-center gap-1.5 text-sm text-[var(--dim)] disabled:opacity-60">
                <RotateCcw className="h-4 w-4" aria-hidden />
                {genGuide.isPending ? "重新生成中…" : "重新生成指南与卡片（卡片掌握度会重置）"}
              </button>
            </>
          )}
        </div>
      )}

      {tab === "cards" && <FlashcardDeck cards={d.flashcards} onGenerate={() => genGuide.mutate(false)} generating={genGuide.isPending} />}
      {tab === "practice" && <PracticePanel detail={d} go={go} />}
      {tab === "source" && (
        <div className="mt-5 space-y-4">
          {m.fileUrl && m.fileMime === "application/pdf" && (
            <div className="overflow-hidden rounded-[var(--radius)] bg-[var(--surface)]">
              <PdfViewer src={m.fileUrl} ariaLabel={`${m.title} PDF 原文`}
                labels={{ loading: "正在加载 PDF…", loadError: "PDF 加载失败", pageError: "这一页渲染失败", previousPage: "上一页", nextPage: "下一页", pageIndicator: (p, t) => `第 ${p} / ${t} 页`, navigationAriaLabel: "PDF 翻页", pageAriaLabel: (p, t) => `PDF 第 ${p} 页，共 ${t} 页` }} />
            </div>
          )}
          {m.fileUrl && m.fileMime?.startsWith("image/") && (
            <img src={m.fileUrl} alt={`${m.title} 的原始照片`} className="w-full rounded-[var(--radius)]" />
          )}
          <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5">
            <h2 className="font-serif-cn text-lg font-bold">资料文字</h2>
            <p className="mt-2 whitespace-pre-wrap leading-relaxed">{m.sourceText}</p>
          </section>
          {confirmDel ? (
            <div className="rounded-[var(--radius)] bg-[var(--coral-bg)] p-4" role="alertdialog" aria-label="确认删除资料">
              <p className="text-sm text-[var(--coral)]">删除这份资料及其指南、卡片和题目？此操作不可恢复。</p>
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={del.isPending} onClick={() => del.mutate()}
                  className="rounded-full bg-[var(--coral)] px-5 py-2 font-semibold text-white disabled:opacity-60">
                  {del.isPending ? "删除中…" : "确认删除"}
                </button>
                <button type="button" onClick={() => setConfirmDel(false)} className="rounded-full bg-[var(--surface)] px-5 py-2 font-medium">取消</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDel(true)} className="inline-flex items-center gap-1.5 text-sm text-[var(--coral)]">
              <Trash2 className="h-4 w-4" aria-hidden />删除这份资料
            </button>
          )}
        </div>
      )}
    </div>
  );
}

type Card = MaterialDetail["flashcards"][number];
type Rating = "again" | "hard" | "good";

function FlashcardDeck({ cards, onGenerate, generating }: {
  cards: Card[]; onGenerate: () => void; generating: boolean;
}) {
  const qc = useQueryClient();
  const dueCards = useMemo(() => cards.filter((c) => c.due), [cards]);
  const [queue, setQueue] = useState<Card[] | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState(0);
  const [lastNext, setLastNext] = useState("");
  const [error, setError] = useState("");
  const startedAt = useRef(Date.now());
  const review = useMutation({
    mutationFn: (args: { id: number; rating: Rating }) => api.reviewFlashcard(args),
    onSuccess: (r) => { setLastNext(r.nextLabel); qc.invalidateQueries({ queryKey: ["dashboard"] }); },
    onError: (e) => setError(errMsg(e)),
  });

  const activeQueue = queue ?? dueCards;
  const startAll = () => { setQueue(cards); setIndex(0); setDone(0); setFlipped(false); startedAt.current = Date.now(); };

  if (cards.length === 0) return (
    <div className="mt-5 rounded-[var(--radius)] bg-[var(--surface)] p-6 text-center">
      <Layers className="mx-auto h-8 w-8 text-[var(--teal)]" aria-hidden />
      <p className="mt-2 font-medium">还没有记忆卡片</p>
      <button type="button" disabled={generating} onClick={onGenerate}
        className="mt-4 rounded-full bg-[var(--accent)] px-6 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-60">
        {generating ? <Spinner label="AI 生成中…" /> : "生成指南与卡片"}
      </button>
    </div>
  );

  if (activeQueue.length === 0) {
    const nextDue = cards.map((c) => c.dueAt).filter(Boolean).sort()[0];
    return (
      <div className="mt-5 rounded-[var(--radius)] bg-[var(--surface)] p-6 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-[var(--teal)]" aria-hidden />
        <p className="font-serif-cn mt-2 text-xl font-bold">今天到期的卡片已复习完</p>
        <p className="mt-1 text-sm text-[var(--dim)]">
          共 {cards.length} 张卡片{nextDue ? `，下一批将在 ${fmtDate(nextDue)} 到期` : ""}。间隔重复会在你快忘记时提醒复习。
        </p>
        <button type="button" onClick={startAll}
          className="mt-4 rounded-full bg-[var(--surface2)] px-6 py-2.5 font-semibold">提前复习全部卡片</button>
      </div>
    );
  }

  if (index >= activeQueue.length) return (
    <div className="mt-5 rounded-[var(--radius)] bg-[var(--surface)] p-6 text-center">
      <CheckCircle2 className="mx-auto h-10 w-10 text-[var(--teal)]" aria-hidden />
      <p className="font-serif-cn mt-2 text-xl font-bold">本轮卡片复习完成</p>
      <p className="mt-1 text-sm text-[var(--dim)]">共复习 {done} 张，每张都已排好下次复习时间。不认识的卡片 10 分钟后会再次到期。</p>
      <button type="button" onClick={startAll}
        className="mt-4 rounded-full bg-[var(--accent)] px-6 py-2.5 font-semibold text-[var(--on-accent)]">再复习一轮</button>
    </div>
  );

  const card = activeQueue[index];
  if (!card) return null;
  const answer = (rating: Rating) => {
    setError("");
    review.mutate({ id: card.id, rating });
    const nextDone = done + 1;
    setDone(nextDone); setFlipped(false); setIndex(index + 1);
    if (index + 1 >= activeQueue.length) {
      const sec = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
      api.logSession({ mode: "flashcards", durationSec: sec, itemsDone: nextDone })
        .then(() => qc.invalidateQueries()).catch(() => {});
    }
  };
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === " " || e.key === "Enter") { if (!flipped) { e.preventDefault(); setFlipped(true); } }
    else if (flipped && e.key === "1") answer("again");
    else if (flipped && e.key === "2") answer("hard");
    else if (flipped && e.key === "3") answer("good");
  };

  return (
    <div className="mt-5" onKeyDown={onKey}>
      <div className="flex items-center justify-between text-sm text-[var(--dim)]">
        <span>{queue ? "全部卡片" : "今日到期队列"} · 第 {index + 1} / {activeQueue.length} 张 · {card.topic}</span>
        <span aria-label={`掌握度 ${card.mastery} / 3`}>{"●".repeat(card.mastery)}{"○".repeat(3 - card.mastery)}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar" aria-valuenow={index} aria-valuemax={activeQueue.length} aria-label="卡片进度">
        <div className="h-full bg-[var(--teal)] transition-all" style={{ width: `${(index / activeQueue.length) * 100}%` }} />
      </div>
      {lastNext && <p className="mt-2 text-xs text-[var(--teal)]" role="status">上一张已安排下次复习：{lastNext}</p>}
      {error && <div className="mt-2"><ErrorNote text={error} /></div>}
      <button type="button" onClick={() => setFlipped((f) => !f)} aria-label={flipped ? "卡片背面，点按翻回正面" : "卡片正面，点按或按空格查看答案"}
        className={`card-flip mt-4 block h-72 w-full text-left ${flipped ? "flipped" : ""}`}>
        <span className="card-flip-inner block h-full w-full">
          <span className="card-face flex flex-col items-center justify-center rounded-[var(--radius)] bg-[var(--surface)] p-6 text-center shadow-sm">
            <span className="font-serif-cn text-2xl font-bold leading-relaxed">{card.front}</span>
            <span className="mt-4 text-sm text-[var(--dim)]">先想一想，再点按查看答案</span>
          </span>
          <span className="card-face card-back flex flex-col items-center justify-center overflow-y-auto rounded-[var(--radius)] bg-[var(--accent)] p-6 text-center text-[var(--on-accent)] shadow-sm">
            <span className="text-lg leading-relaxed">{card.back}</span>
          </span>
        </span>
      </button>
      {flipped ? (
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <button type="button" onClick={() => answer("again")} aria-label="不认识，10 分钟后再次复习（快捷键 1）"
            className="rounded-2xl bg-[var(--coral-bg)] py-3 font-semibold text-[var(--coral)]">
            不认识<span className="block text-xs font-normal opacity-80">10 分钟后</span>
          </button>
          <button type="button" onClick={() => answer("hard")} aria-label="有点模糊，明天左右再复习（快捷键 2）"
            className="rounded-2xl bg-[var(--amber-bg)] py-3 font-semibold text-[var(--amber)]">
            模糊<span className="block text-xs font-normal opacity-80">明天左右</span>
          </button>
          <button type="button" onClick={() => answer("good")} aria-label="记住了，间隔拉长复习（快捷键 3）"
            className="rounded-2xl bg-[var(--teal)] py-3 font-semibold text-[var(--on-accent)]">
            <span className="inline-flex items-center gap-1"><Check className="h-4 w-4" aria-hidden />记住了</span>
            <span className="block text-xs font-normal opacity-85">间隔拉长</span>
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setFlipped(true)}
          className="mt-4 w-full rounded-full bg-[var(--surface2)] py-3 font-semibold">查看答案</button>
      )}
      <p className="mt-3 hidden text-center text-xs text-[var(--dim)] sm:block">键盘：空格翻卡 · 1 不认识 · 2 模糊 · 3 记住了</p>
    </div>
  );
}

function QuestionCountPicker({ id, label, value, onChange }: {
  id: string; label: string; value: number; onChange: (n: number) => void;
}) {
  const presets = [5, 10, 15, 20];
  const isCustom = !presets.includes(value);
  const [customText, setCustomText] = useState(isCustom ? String(value) : "");
  return (
    <div>
      <span id={`${id}-label`} className="text-sm font-medium">{label}</span>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5" role="group" aria-labelledby={`${id}-label`}>
        {presets.map((n) => (
          <button key={n} type="button" aria-pressed={value === n} onClick={() => onChange(n)}
            className={`rounded-full px-3.5 py-2 text-sm font-semibold ${value === n ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
            {n} 题
          </button>
        ))}
        <label className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${isCustom ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
          自定义
          <input id={id} type="number" min={1} max={30} inputMode="numeric" aria-label={`${label}自定义数量（1–30）`}
            value={isCustom ? value : customText} placeholder="1–30"
            onChange={(e) => {
              setCustomText(e.target.value);
              const n = Math.round(Number(e.target.value));
              if (Number.isFinite(n) && n >= 1) onChange(Math.min(30, n));
            }}
            className="w-14 rounded-md border border-[var(--border)] bg-[var(--bg)] px-1.5 py-1 text-center text-sm text-[var(--text)]" />
        </label>
      </div>
    </div>
  );
}

function PracticePanel({ detail, go }: { detail: MaterialDetail; go: (v: View) => void }) {
  const qc = useQueryClient();
  const [practiceCount, setPracticeCount] = useState(10);
  const [examCount, setExamCount] = useState(10);
  const [difficulty, setDifficulty] = useState<"混合" | "基础" | "中等" | "挑战">("混合");
  const [types, setTypes] = useState<"mixed" | "choice">("mixed");
  const [topic, setTopic] = useState("");
  const [error, setError] = useState("");
  const gen = useMutation({
    mutationFn: (kind: "practice" | "exam") => api.generateQuestions({
      materialId: detail.material.id, kind, count: kind === "exam" ? examCount : practiceCount,
      topic: topic.trim(), difficulty, types,
    }),
    onSuccess: ({ setId }) => { qc.invalidateQueries(); go({ name: "quiz", setId }); },
    onError: (e) => setError(errMsg(e)),
  });

  return (
    <div className="mt-5">
      <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5">
        <h2 className="font-serif-cn flex items-center gap-2 text-lg font-bold">
          <Brain className="h-5 w-5 text-[var(--teal)]" aria-hidden />AI 出题
        </h2>
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="q-topic" className="text-sm font-medium">指定知识点（可选）</label>
            <input id="q-topic" {...FIELDS.generateQuestions.topic} value={topic} onChange={(e) => setTopic(e.target.value)}
              placeholder="例如：光反应与暗反应的区别" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <QuestionCountPicker id="q-practice-count" label="练习题量" value={practiceCount} onChange={setPracticeCount} />
            <QuestionCountPicker id="q-exam-count" label="模拟考题量" value={examCount} onChange={setExamCount} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="q-diff" className="text-sm font-medium">难度</label>
              <select id="q-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2.5">
                {["混合", "基础", "中等", "挑战"].map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="q-types" className="text-sm font-medium">题型</label>
              <select id="q-types" value={types} onChange={(e) => setTypes(e.target.value as typeof types)}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2.5">
                <option value="mixed">混合题型</option>
                <option value="choice">只选择题</option>
              </select>
            </div>
          </div>
          <p className="text-xs text-[var(--dim)]">
            {categoryLabel(detail.material.category)}：{categoryOf(detail.material.category).formatNote}
            混合题型包含选择、判断、填空和简答；简答/写作由 AI 按评分要点批改，真实听力与口语录音在下方入口。
          </p>
          {error && <ErrorNote text={error} />}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" disabled={gen.isPending} onClick={() => { setError(""); gen.mutate("practice"); }}
              className="rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
              {gen.isPending ? <Spinner label="出题中…" /> : "专项练习"}
            </button>
            <button type="button" disabled={gen.isPending} onClick={() => { setError(""); gen.mutate("exam"); }}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--surface2)] py-3 font-semibold disabled:opacity-60">
              <Timer className="h-4 w-4" aria-hidden />模拟考试
            </button>
          </div>
          <p className="text-xs text-[var(--dim)]">专项练习逐题讲解；模拟考试限时作答（每题约 2 分钟），可标记题目，交卷前会提醒未答题。</p>
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={() => go({ name: "audio", tab: "listening", materialId: detail.material.id })}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--teal-bg)] py-3 text-sm font-semibold text-[var(--teal)]">
              <Headphones className="h-4 w-4" aria-hidden />听力练习
            </button>
            <button type="button" onClick={() => go({ name: "audio", tab: "speaking", materialId: detail.material.id })}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--teal-bg)] py-3 text-sm font-semibold text-[var(--teal)]">
              <Mic className="h-4 w-4" aria-hidden />口语录音
            </button>
            <button type="button" onClick={() => go({ name: "writing", materialId: detail.material.id })}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--teal-bg)] py-3 text-sm font-semibold text-[var(--teal)]">
              <PenLine className="h-4 w-4" aria-hidden />写作批改
            </button>
          </div>
          <p className="text-xs text-[var(--dim)]">写作批改会绑定这份资料出题或检查论据，并按对应考试评分标准逐句批注。</p>
        </div>
      </section>

      {detail.sets.length > 0 && (
        <>
          <h3 className="font-serif-cn mt-6 text-lg font-bold">已生成的题目</h3>
          <ul className="mt-2 divide-y divide-[var(--border)] rounded-[var(--radius)] bg-[var(--surface)] px-4">
            {detail.sets.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                <button type="button" onClick={() => go({ name: "quiz", setId: s.id })} className="flex min-w-0 flex-1 items-center justify-between gap-3 py-3 text-left">
                  <span><span className="font-medium">{s.title}</span>
                    <span className="block text-xs text-[var(--dim)]">{KIND_LABEL[s.kind] ?? s.kind} · {s.questionCount} 题 · {fmtDate(s.createdAt)}</span></span>
                  <Play className="h-4 w-4 shrink-0 text-[var(--dim)]" aria-hidden />
                </button>
                <ShareButton target={{ kind: "set", refId: s.id, title: s.title }} label="分享题集" className="shrink-0" />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/* ---------------- Quiz / Exam ---------------- */

type Feedback = ApiResponse<typeof api, "submitAnswer">;
type ExamResult = ApiResponse<typeof api, "submitExam">;
type AnswerState = { index: number; text: string };

function QuizRunner({ setId, go }: { setId: number; go: (v: View) => void }) {
  const qc = useQueryClient();
  const setQuery = useQuery({ queryKey: ["set", setId], queryFn: () => api.getQuestionSet({ id: setId }) });
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, AnswerState>>({});
  const [feedbacks, setFeedbacks] = useState<Record<number, Feedback>>({});
  const [flagged, setFlagged] = useState<Set<number>>(new Set());
  const [finished, setFinished] = useState(false);
  const [examResult, setExamResult] = useState<ExamResult | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [error, setError] = useState("");
  const startedAt = useRef(Date.now());
  const questionStartedAt = useRef(Date.now());
  const submittedRef = useRef(false);

  const set: QuestionSet | undefined = setQuery.data;
  const isExam = set?.kind === "exam";
  const isAnswered = (q: QuestionSet["questions"][number]) => {
    const a = answers[q.id];
    if (!a) return false;
    return q.qtype === "fill" || q.qtype === "short" ? a.text.trim().length > 0 : a.index >= 0;
  };

  useEffect(() => {
    if (set?.timeLimitSec && secondsLeft === null && !examResult) setSecondsLeft(set.timeLimitSec);
  }, [set, secondsLeft, examResult]);

  const submitExam = useMutation({
    mutationFn: () => api.submitExam({
      setId,
      answers: (set?.questions ?? []).map((q) => ({
        questionId: q.id, chosenIndex: answers[q.id]?.index ?? -1, chosenText: answers[q.id]?.text ?? "",
      })),
      durationSec: Math.round((Date.now() - startedAt.current) / 1000),
    }),
    onSuccess: (r) => { setExamResult(r); setConfirmSubmit(false); qc.invalidateQueries(); },
    onError: (e) => { submittedRef.current = false; setConfirmSubmit(false); setError(errMsg(e)); },
  });

  useEffect(() => {
    if (!isExam || secondsLeft === null || examResult) return;
    if (secondsLeft <= 0) {
      if (!submittedRef.current) { submittedRef.current = true; submitExam.mutate(); }
      return;
    }
    const t = setTimeout(() => setSecondsLeft(secondsLeft - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isExam, secondsLeft, examResult]);

  const submitAnswer = useMutation({
    mutationFn: (q: QuestionSet["questions"][number]) => api.submitAnswer({
      questionId: q.id,
      chosenIndex: answers[q.id]?.index ?? -1,
      chosenText: answers[q.id]?.text ?? "",
      durationSec: Math.round((Date.now() - questionStartedAt.current) / 1000),
    }),
    onSuccess: (r, q) => {
      setFeedbacks((f) => ({ ...f, [q.id]: r }));
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["mistakes"] });
    },
    onError: (e) => setError(errMsg(e)),
  });

  if (setQuery.isPending) return <p className="py-16 text-center text-[var(--dim)]"><Spinner label="加载题目…" /></p>;
  if (setQuery.error || !set) return (
    <div className="py-16 text-center">
      <p className="text-[var(--coral)]">{setQuery.error ? errMsg(setQuery.error) : "加载失败"}</p>
      <button type="button" onClick={() => go({ name: "home" })} className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 font-medium text-[var(--on-accent)]">返回首页</button>
    </div>
  );

  const backTarget: View = set.materialId ? { name: "material", id: set.materialId, tab: "practice" } : { name: "home" };
  const jumpTo = (i: number) => { setIndex(i); questionStartedAt.current = Date.now(); };
  const toggleFlag = (qid: number) => setFlagged((prev) => {
    const next = new Set(prev);
    if (next.has(qid)) next.delete(qid); else next.add(qid);
    return next;
  });

  if (examResult) {
    const pct = examResult.total ? Math.round((examResult.score / examResult.total) * 100) : 0;
    return (
      <div className="pt-6">
        <section className="rounded-[var(--radius)] bg-[var(--accent)] p-6 text-center text-[var(--on-accent)]">
          <GraduationCap className="mx-auto h-9 w-9" aria-hidden />
          <p className="font-serif-cn mt-2 text-3xl font-bold">{examResult.score} / {examResult.total} 题</p>
          <p className="mt-1 opacity-80">得分率 {pct}% · 错题已自动收进错题本</p>
        </section>
        <div className="mt-5 space-y-4">
          {examResult.results.map((r, i) => (
            <article key={r.questionId} className="rounded-[var(--radius)] bg-[var(--surface)] p-5">
              <p className="flex items-start gap-2 font-medium leading-relaxed">
                {r.correct
                  ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--teal)]" aria-hidden />
                  : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--coral)]" aria-hidden />}
                <span>{i + 1}. <span className="text-xs text-[var(--dim)]">[{QTYPE_LABEL[r.qtype] ?? r.qtype}]</span> {r.stem}</span>
              </p>
              {r.options.length > 0 ? (
                <ul className="mt-3 space-y-1.5 text-sm">
                  {r.options.map((o, j) => (
                    <li key={j} className={`rounded-lg px-3 py-2 ${j === r.answerIndex ? "bg-[var(--teal-bg)] font-medium" : j === r.chosenIndex ? "bg-[var(--coral-bg)]" : "bg-[var(--bg)]"}`}>
                      {r.qtype === "truefalse" ? o : `${"ABCD"[j]}. ${o}`}{j === r.answerIndex ? " ✓" : j === r.chosenIndex ? "（你的选择）" : ""}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-3 space-y-1.5 text-sm">
                  <p className={`rounded-lg px-3 py-2 ${r.correct ? "bg-[var(--teal-bg)]" : "bg-[var(--coral-bg)]"}`}>
                    你的答案：{r.chosenText.trim() || "（未作答）"}
                  </p>
                  {!r.correct && <p className="rounded-lg bg-[var(--teal-bg)] px-3 py-2">参考答案：{r.correctAnswerText}</p>}
                </div>
              )}
              {r.chosenIndex === -1 && r.options.length > 0 && <p className="mt-2 text-sm text-[var(--coral)]">这题未作答。</p>}
              {r.feedback && <p className="mt-2 text-sm text-[var(--dim)]">批改反馈：{r.feedback}</p>}
              <p className="mt-3 text-sm leading-relaxed"><span className="font-semibold">讲解 · </span>{r.explanation}</p>
              {!r.correct && <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]"><span className="font-semibold text-[var(--coral)]">为什么容易错 · </span>{r.mistakeAnalysis}</p>}
              <p className="mt-2 text-xs text-[var(--dim)]">知识点：{r.topic}</p>
            </article>
          ))}
        </div>
        <ResultActions go={go} backTarget={backTarget} />
      </div>
    );
  }

  const answeredCount = set.questions.filter(isAnswered).length;
  const gradedCount = Object.keys(feedbacks).length;
  const correctCount = Object.values(feedbacks).filter((f) => f.correct).length;

  if (finished) {
    const total = set.questions.length;
    return (
      <div className="pt-6">
        <section className="rounded-[var(--radius)] bg-[var(--accent)] p-6 text-center text-[var(--on-accent)]">
          <Target className="mx-auto h-9 w-9" aria-hidden />
          <p className="font-serif-cn mt-2 text-3xl font-bold">答对 {correctCount} / {total} 题</p>
          <p className="mt-1 opacity-80">{correctCount === total ? "全部答对，这个知识点掌握得很扎实。" : "错题已收进错题本，薄弱知识点已更新。"}</p>
        </section>
        <ResultActions go={go} backTarget={backTarget} />
      </div>
    );
  }

  const q = set.questions[index];
  if (!q) return null;
  const feedback = feedbacks[q.id];
  const current = answers[q.id] ?? { index: -1, text: "" };
  const unansweredIdx = set.questions.map((qq, i) => (isAnswered(qq) ? -1 : i)).filter((i) => i >= 0);
  const doSubmitExam = () => {
    if (!submittedRef.current) { submittedRef.current = true; submitExam.mutate(); }
  };
  const onKey = (e: ReactKeyboardEvent) => {
    if (feedback || q.options.length === 0) return;
    const n = ["1", "2", "3", "4"].indexOf(e.key);
    const letter = ["a", "b", "c", "d"].indexOf(e.key.toLowerCase());
    const pick = n >= 0 ? n : letter;
    if (pick >= 0 && pick < q.options.length) {
      setAnswers((a) => ({ ...a, [q.id]: { index: pick, text: a[q.id]?.text ?? "" } }));
    }
  };

  return (
    <div className="pt-5" onKeyDown={onKey}>
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => go(backTarget)} className="inline-flex items-center gap-1 text-sm text-[var(--dim)]">
          <ChevronLeft className="h-4 w-4" aria-hidden />退出
        </button>
        <span className="text-sm text-[var(--dim)]">{KIND_LABEL[set.kind] ?? set.kind} · 第 {index + 1} / {set.questions.length} 题</span>
        {isExam && secondsLeft !== null ? (
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold ${secondsLeft < 60 ? "bg-[var(--coral-bg)] text-[var(--coral)]" : "bg-[var(--surface2)]"}`}
            role="timer" aria-label={`考试剩余时间 ${Math.floor(secondsLeft / 60)} 分 ${secondsLeft % 60} 秒`}>
            <Clock className="h-4 w-4" aria-hidden />{Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
          </span>
        ) : (
          <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-sm font-semibold" aria-label={`已答对 ${correctCount} 题，共批改 ${gradedCount} 题`}>
            {correctCount}/{gradedCount} 对
          </span>
        )}
      </div>
      <h1 className="font-serif-cn mt-3 text-xl font-bold">{set.title}</h1>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar"
        aria-valuenow={isExam ? answeredCount : gradedCount} aria-valuemax={set.questions.length} aria-label="答题进度">
        <div className="h-full bg-[var(--teal)] transition-all"
          style={{ width: `${((isExam ? answeredCount : gradedCount) / Math.max(1, set.questions.length)) * 100}%` }} />
      </div>
      {error && <div className="mt-3"><ErrorNote text={error} /></div>}

      <div className="mt-4 flex flex-wrap items-center gap-1.5" role="group" aria-label="题目导航">
        {set.questions.map((qq, i) => {
          const fb = feedbacks[qq.id];
          const state = fb ? (fb.correct ? "已答对" : "已答错") : isAnswered(qq) ? "已答" : "未答";
          return (
            <button key={qq.id} type="button" onClick={() => jumpTo(i)}
              aria-label={`跳到第 ${i + 1} 题（${QTYPE_LABEL[qq.qtype] ?? qq.qtype}，${state}${flagged.has(qq.id) ? "，已标记" : ""}）`}
              aria-current={i === index ? "true" : undefined}
              className={`relative h-9 w-9 rounded-full text-sm ${
                i === index ? "bg-[var(--accent)] font-bold text-[var(--on-accent)]"
                : fb ? (fb.correct ? "bg-[var(--teal-bg)] text-[var(--teal)]" : "bg-[var(--coral-bg)] text-[var(--coral)]")
                : isAnswered(qq) ? "bg-[var(--teal-bg)] text-[var(--teal)]" : "bg-[var(--surface)] text-[var(--dim)]"}`}>
              {i + 1}
              {flagged.has(qq.id) && <Flag className="absolute -right-0.5 -top-0.5 h-3 w-3 fill-[var(--amber)] text-[var(--amber)]" aria-hidden />}
            </button>
          );
        })}
        <span className="ml-1 text-xs text-[var(--dim)]">{isExam ? `已答 ${answeredCount}/${set.questions.length}` : `已批改 ${gradedCount}/${set.questions.length}`}</span>
      </div>

      <section className="mt-4 rounded-[var(--radius)] bg-[var(--surface)] p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-[var(--dim)]">
            <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 font-medium">{QTYPE_LABEL[q.qtype] ?? q.qtype}</span>
            {" "}{q.topic} · {q.difficulty}
          </p>
          <button type="button" onClick={() => toggleFlag(q.id)} aria-pressed={flagged.has(q.id)}
            aria-label={flagged.has(q.id) ? "取消标记这道题" : "标记这道题，稍后回看"}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${flagged.has(q.id) ? "bg-[var(--amber-bg)] text-[var(--amber)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
            <Flag className={`h-3.5 w-3.5 ${flagged.has(q.id) ? "fill-[var(--amber)]" : ""}`} aria-hidden />
            {flagged.has(q.id) ? "已标记" : "标记"}
          </button>
        </div>
        <p className="mt-2 text-lg font-medium leading-relaxed">{q.stem}</p>

        {q.options.length > 0 ? (
          <div className="mt-4 space-y-2.5" role="group" aria-label="选项">
            {q.options.map((o, j) => {
              const selected = current.index === j;
              let cls = "bg-[var(--bg)]";
              if (feedback) {
                if (j === feedback.answerIndex) cls = "bg-[var(--teal-bg)] font-medium";
                else if (selected) cls = "bg-[var(--coral-bg)]";
              } else if (selected) cls = "bg-[var(--surface2)] font-medium ring-2 ring-[var(--accent)]";
              return (
                <button key={j} type="button" disabled={!!feedback}
                  aria-pressed={selected} aria-label={`选项 ${q.qtype === "truefalse" ? o : `${"ABCD"[j]}：${o}`}`}
                  onClick={() => setAnswers((a) => ({ ...a, [q.id]: { index: j, text: a[q.id]?.text ?? "" } }))}
                  className={`w-full rounded-lg px-4 py-3 text-left leading-relaxed ${cls}`}>
                  {q.qtype !== "truefalse" && <span className="mr-2 font-semibold">{"ABCD"[j]}.</span>}{o}
                  {feedback && j === feedback.answerIndex ? " ✓" : ""}
                </button>
              );
            })}
          </div>
        ) : q.qtype === "fill" ? (
          <div className="mt-4">
            <label htmlFor="fill-answer" className="text-sm font-medium">你的答案</label>
            <input id="fill-answer" {...FIELDS.submitAnswer.chosenText} value={current.text} disabled={!!feedback}
              onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: { index: -1, text: e.target.value } }))}
              placeholder="填写空缺处的内容" autoComplete="off"
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-3 disabled:opacity-70" />
          </div>
        ) : (
          <div className="mt-4">
            <label htmlFor="short-answer" className="text-sm font-medium">你的回答（抓住要点即可，AI 按要点批改）</label>
            <textarea id="short-answer" {...FIELDS.submitAnswer.chosenText} value={current.text} disabled={!!feedback} rows={4}
              onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: { index: -1, text: e.target.value } }))}
              placeholder="用自己的话写出核心要点…"
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-3 disabled:opacity-70" />
          </div>
        )}

        {feedback && (
          <div className={`mt-4 rounded-lg px-4 py-3 ${feedback.correct ? "bg-[var(--teal-bg)]" : "bg-[var(--coral-bg)]"}`} role="status">
            <p className="font-semibold">
              {feedback.correct ? "答对了！" : q.options.length > 0 && q.qtype !== "truefalse"
                ? `答错了，正确答案是 ${"ABCD"[feedback.answerIndex]}`
                : `答错了，参考答案：${feedback.correctAnswerText}`}
            </p>
            {feedback.feedback && <p className="mt-1 text-sm">批改反馈：{feedback.feedback}</p>}
            <p className="mt-1.5 text-sm leading-relaxed"><span className="font-semibold">讲解 · </span>{feedback.explanation}</p>
            {!feedback.correct && (
              <p className="mt-1.5 text-sm leading-relaxed"><span className="font-semibold">为什么容易错 · </span>{feedback.mistakeAnalysis}</p>
            )}
          </div>
        )}
      </section>

      {confirmSubmit && isExam && (
        <div className="mt-4 rounded-[var(--radius)] bg-[var(--amber-bg)] p-4" role="alertdialog" aria-label="交卷确认">
          <p className="font-semibold text-[var(--amber)]">
            {unansweredIdx.length > 0
              ? `还有 ${unansweredIdx.length} 道题未作答（第 ${unansweredIdx.map((i) => i + 1).join("、")} 题）`
              : "全部题目已作答"}
            {flagged.size > 0 ? `，另有 ${flagged.size} 道标记题` : ""}。确认交卷？
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {unansweredIdx.length > 0 && (
              <button type="button" onClick={() => { setConfirmSubmit(false); jumpTo(unansweredIdx[0] ?? 0); }}
                className="rounded-full bg-[var(--surface)] px-4 py-2 font-medium">先去补答</button>
            )}
            <button type="button" disabled={submitExam.isPending} onClick={doSubmitExam}
              className="rounded-full bg-[var(--teal)] px-5 py-2 font-semibold text-[var(--on-accent)] disabled:opacity-60">
              {submitExam.isPending ? <Spinner label="交卷批改中…" /> : "确认交卷"}
            </button>
            <button type="button" onClick={() => setConfirmSubmit(false)} className="rounded-full px-4 py-2 font-medium">继续作答</button>
          </div>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <button type="button" disabled={index === 0} onClick={() => jumpTo(index - 1)}
          className="rounded-full bg-[var(--surface)] py-3 font-semibold disabled:opacity-40">上一题</button>
        {isExam ? (
          index < set.questions.length - 1 ? (
            <button type="button" onClick={() => jumpTo(index + 1)}
              className="rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)]">下一题</button>
          ) : (
            <button type="button" disabled={submitExam.isPending} onClick={() => setConfirmSubmit(true)}
              className="rounded-full bg-[var(--teal)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
              {submitExam.isPending ? <Spinner label="交卷中…" /> : `交卷（已答 ${answeredCount}/${set.questions.length}）`}
            </button>
          )
        ) : feedback ? (
          index < set.questions.length - 1 ? (
            <button type="button" onClick={() => jumpTo(index + 1)}
              className="rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)]">下一题</button>
          ) : (
            <button type="button" onClick={() => setFinished(true)}
              className="rounded-full bg-[var(--teal)] py-3 font-semibold text-[var(--on-accent)]">查看结果</button>
          )
        ) : (
          <button type="button" disabled={!isAnswered(q) || submitAnswer.isPending}
            onClick={() => { setError(""); submitAnswer.mutate(q); }}
            className="rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-40">
            {submitAnswer.isPending ? <Spinner label="批改中…" /> : !isAnswered(q) ? "先作答" : "提交答案"}
          </button>
        )}
      </div>
      {isExam && index < set.questions.length - 1 && (
        <button type="button" disabled={submitExam.isPending} onClick={() => setConfirmSubmit(true)}
          className="mt-3 w-full rounded-full bg-[var(--surface2)] py-2.5 text-sm font-semibold disabled:opacity-60">
          提前交卷（已答 {answeredCount}/{set.questions.length}）
        </button>
      )}
      {!isExam && gradedCount === set.questions.length && !finished && (
        <button type="button" onClick={() => setFinished(true)}
          className="mt-3 w-full rounded-full bg-[var(--teal)] py-3 font-semibold text-[var(--on-accent)]">全部答完，查看结果</button>
      )}
      <p className="mt-3 hidden text-center text-xs text-[var(--dim)] sm:block">键盘：数字键 1-4 或 A-D 选择选项</p>
    </div>
  );
}

function ResultActions({ go, backTarget }: { go: (v: View) => void; backTarget: View }) {
  return (
    <div className="mt-6 grid grid-cols-2 gap-3">
      <button type="button" onClick={() => go({ name: "mistakes" })}
        className="rounded-full bg-[var(--coral-bg)] py-3 font-semibold text-[var(--coral)]">查看错题本</button>
      <button type="button" onClick={() => go(backTarget)}
        className="rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)]">回到资料</button>
      <button type="button" onClick={() => go({ name: "progress" })}
        className="col-span-2 rounded-full bg-[var(--surface)] py-3 font-semibold">查看学习进度</button>
    </div>
  );
}

/* ---------------- Mistakes ---------------- */

type Mistake = ApiResponse<typeof api, "listMistakes">["mistakes"][number];

function Mistakes({ go }: { go: (v: View) => void }) {
  const qc = useQueryClient();
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("全部");
  const [topicFilter, setTopicFilter] = useState("全部");
  const [statusFilter, setStatusFilter] = useState<"open" | "mastered" | "all">("open");
  const [error, setError] = useState("");
  const mistakes = useQuery({ queryKey: ["mistakes"], queryFn: () => api.listMistakes({}) });
  const genAll = useMutation({
    mutationFn: () => api.generateQuestions({ materialId: null, kind: "mistake_retry", count: 8, topic: "", difficulty: "混合", types: "mixed" }),
    onSuccess: ({ setId }) => { qc.invalidateQueries(); go({ name: "quiz", setId }); },
    onError: (e) => setError(errMsg(e)),
  });

  const all = mistakes.data?.mistakes ?? [];
  const mistakeCategories = Array.from(new Set(all.map((m) => m.category)));
  const subjects = ["全部", ...Array.from(new Set(all.filter((m) => categoryFilter === "all" || m.category === categoryFilter).map((m) => m.subject)))];
  const topics = ["全部", ...Array.from(new Set(all.filter((m) => (categoryFilter === "all" || m.category === categoryFilter) && (subjectFilter === "全部" || m.subject === subjectFilter)).map((m) => m.topic)))];
  const filtered = all.filter((m) =>
    (categoryFilter === "all" || m.category === categoryFilter)
    && (subjectFilter === "全部" || m.subject === subjectFilter)
    && (topicFilter === "全部" || m.topic === topicFilter)
    && (statusFilter === "all" || (statusFilter === "mastered") === m.mastered));
  const openCount = all.filter((m) => !m.mastered).length;

  return (
    <div className="pt-6">
      <h1 className="font-serif-cn text-3xl font-bold">错题本</h1>
      <p className="mt-1 text-sm text-[var(--dim)]">答错的题会自动收进来。重做答对、或手动标记已掌握后，就不再出现在待订正列表。</p>
      {mistakes.isPending && <p className="py-12 text-center text-[var(--dim)]"><Spinner label="加载错题…" /></p>}
      {mistakes.error && <div className="mt-4"><ErrorNote text={errMsg(mistakes.error)} /></div>}
      {error && <div className="mt-4"><ErrorNote text={error} /></div>}
      {mistakes.data && all.length === 0 && (
        <div className="mt-8 rounded-[var(--radius)] bg-[var(--surface)] p-8 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-[var(--teal)]" aria-hidden />
          <p className="font-serif-cn mt-2 text-xl font-bold">没有待订正的错题</p>
          <p className="mt-1 text-sm text-[var(--dim)]">去做一组练习，答错的题会出现在这里。</p>
          <button type="button" onClick={() => go({ name: "home" })}
            className="mt-4 rounded-full bg-[var(--accent)] px-6 py-2.5 font-semibold text-[var(--on-accent)]">回到首页练习</button>
        </div>
      )}
      {all.length > 0 && (
        <>
          <div className="mt-5 grid grid-cols-3 gap-1 rounded-full bg-[var(--surface2)] p-1" role="group" aria-label="按状态筛选错题">
            {([["open", `待订正 ${openCount}`], ["mastered", `已掌握 ${all.length - openCount}`], ["all", `全部 ${all.length}`]] as const).map(([key, label]) => (
              <button key={key} type="button" onClick={() => setStatusFilter(key)} aria-pressed={statusFilter === key}
                className={`rounded-full py-2 text-sm ${statusFilter === key ? "bg-[var(--surface)] font-semibold shadow-sm" : "text-[var(--dim)]"}`}>{label}</button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="mistake-category" className="text-sm font-medium">考试类别</label>
              <select id="mistake-category" value={categoryFilter}
                onChange={(e) => { setCategoryFilter(e.target.value); setSubjectFilter("全部"); setTopicFilter("全部"); }}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2.5">
                <option value="all">全部类别</option>
                {mistakeCategories.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="mistake-subject" className="text-sm font-medium">科目 / 技能</label>
              <select id="mistake-subject" value={subjectFilter}
                onChange={(e) => { setSubjectFilter(e.target.value); setTopicFilter("全部"); }}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2.5">
                {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="mistake-topic" className="text-sm font-medium">知识点</label>
              <select id="mistake-topic" value={topicFilter} onChange={(e) => setTopicFilter(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2.5">
                {topics.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          {openCount > 0 && (
            <button type="button" disabled={genAll.isPending} onClick={() => { setError(""); genAll.mutate(); }}
              className="mt-4 w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
              {genAll.isPending ? <Spinner label="AI 正在出同类题…" /> : `针对 ${openCount} 道待订正错题练同类题`}
            </button>
          )}

          {filtered.length === 0 ? (
            <p className="mt-8 rounded-[var(--radius)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--dim)]">
              这个筛选下没有错题。{statusFilter === "open" ? "待订正的都处理完了，做得好。" : ""}
            </p>
          ) : (
            <ul className="mt-5 space-y-3">
              {filtered.map((m) => <MistakeCard key={m.questionId} m={m} go={go} />)}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function MistakeCard({ m, go }: { m: Mistake; go: (v: View) => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [redo, setRedo] = useState(false);
  const [answer, setAnswer] = useState<AnswerState>({ index: -1, text: "" });
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [error, setError] = useState("");
  const mark = useMutation({
    mutationFn: (mastered: boolean) => api.markMistake({ questionId: m.questionId, mastered }),
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => setError(errMsg(e)),
  });
  const similar = useMutation({
    mutationFn: () => api.generateQuestions({
      materialId: m.materialId, kind: "mistake_retry", count: 5, topic: m.topic, difficulty: "混合", types: "mixed",
    }),
    onSuccess: ({ setId }) => { qc.invalidateQueries(); go({ name: "quiz", setId }); },
    onError: (e) => setError(errMsg(e)),
  });
  const redoSubmit = useMutation({
    mutationFn: () => api.submitAnswer({ questionId: m.questionId, chosenIndex: answer.index, chosenText: answer.text, durationSec: 0 }),
    onSuccess: (r) => { setFeedback(r); qc.invalidateQueries({ queryKey: ["dashboard"] }); },
    onError: (e) => setError(errMsg(e)),
  });
  const canSubmit = m.options.length > 0 ? answer.index >= 0 : answer.text.trim().length > 0;
  const yourAnswer = m.options.length > 0
    ? (m.chosenIndex >= 0 ? (m.qtype === "truefalse" ? m.options[m.chosenIndex] : `${"ABCD"[m.chosenIndex]}. ${m.options[m.chosenIndex] ?? ""}`) : "未作答")
    : (m.chosenText.trim() || "未作答");

  return (
    <li className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full text-left">
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--dim)]">
          <span>{categoryLabel(m.category)} · {m.subject} · {m.topic} · {QTYPE_LABEL[m.qtype] ?? m.qtype} · {fmtDate(m.answeredAt)}</span>
          {m.mastered && <span className="rounded-full bg-[var(--teal-bg)] px-2 py-0.5 font-semibold text-[var(--teal)]">已掌握</span>}
        </span>
        <span className="mt-1 block font-medium leading-relaxed">{m.stem}</span>
        <span className="mt-1 block text-sm text-[var(--coral)]">
          你答了「{yourAnswer}」，正确答案「{m.correctAnswerText}」· {open ? "收起" : "看讲解"}
        </span>
      </button>
      {open && (
        <div className="mt-3 border-t border-[var(--border)] pt-3">
          {m.options.length > 0 && (
            <ul className="space-y-1.5 text-sm">
              {m.options.map((o, j) => (
                <li key={j} className={`rounded-lg px-3 py-2 ${j === m.answerIndex ? "bg-[var(--teal-bg)] font-medium" : j === m.chosenIndex ? "bg-[var(--coral-bg)]" : "bg-[var(--bg)]"}`}>
                  {m.qtype === "truefalse" ? o : `${"ABCD"[j]}. ${o}`}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm leading-relaxed"><span className="font-semibold">讲解 · </span>{m.explanation}</p>
          <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]"><span className="font-semibold text-[var(--coral)]">为什么容易错 · </span>{m.mistakeAnalysis}</p>
          {error && <div className="mt-3"><ErrorNote text={error} /></div>}

          {redo && !feedback && (
            <div className="mt-4 rounded-lg bg-[var(--bg)] p-3">
              <p className="text-sm font-semibold">重做这道题</p>
              {m.options.length > 0 ? (
                <div className="mt-2 space-y-2" role="group" aria-label="重做选项">
                  {m.options.map((o, j) => (
                    <button key={j} type="button" aria-pressed={answer.index === j}
                      aria-label={`选项 ${m.qtype === "truefalse" ? o : `${"ABCD"[j]}：${o}`}`}
                      onClick={() => setAnswer({ index: j, text: "" })}
                      className={`w-full rounded-lg px-3 py-2.5 text-left text-sm ${answer.index === j ? "bg-[var(--surface2)] font-medium ring-2 ring-[var(--accent)]" : "bg-[var(--surface)]"}`}>
                      {m.qtype === "truefalse" ? o : `${"ABCD"[j]}. ${o}`}
                    </button>
                  ))}
                </div>
              ) : m.qtype === "fill" ? (
                <input aria-label="重做填空答案" {...FIELDS.submitAnswer.chosenText} value={answer.text} autoComplete="off"
                  onChange={(e) => setAnswer({ index: -1, text: e.target.value })} placeholder="填写你的答案"
                  className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5" />
              ) : (
                <textarea aria-label="重做简答答案" {...FIELDS.submitAnswer.chosenText} value={answer.text} rows={3}
                  onChange={(e) => setAnswer({ index: -1, text: e.target.value })} placeholder="写出核心要点…"
                  className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5" />
              )}
              <button type="button" disabled={!canSubmit || redoSubmit.isPending}
                onClick={() => { setError(""); redoSubmit.mutate(); }}
                className="mt-3 w-full rounded-full bg-[var(--accent)] py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-40">
                {redoSubmit.isPending ? <Spinner label="批改中…" /> : "提交重做答案"}
              </button>
            </div>
          )}
          {feedback && (
            <div className={`mt-4 rounded-lg px-4 py-3 ${feedback.correct ? "bg-[var(--teal-bg)]" : "bg-[var(--coral-bg)]"}`} role="status">
              <p className="font-semibold">{feedback.correct ? "这次答对了，已移出待订正错题。" : `还是不对，参考答案：${feedback.correctAnswerText}`}</p>
              {feedback.feedback && <p className="mt-1 text-sm">批改反馈：{feedback.feedback}</p>}
              <button type="button" onClick={() => qc.invalidateQueries({ queryKey: ["mistakes"] })}
                className="mt-2 text-sm font-semibold text-[var(--teal)]">刷新错题本</button>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {!redo && (
              <button type="button" onClick={() => setRedo(true)}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-semibold">
                <RotateCcw className="h-4 w-4" aria-hidden />重做原题
              </button>
            )}
            <button type="button" disabled={similar.isPending} onClick={() => { setError(""); similar.mutate(); }}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-semibold disabled:opacity-60">
              <Sparkles className="h-4 w-4" aria-hidden />{similar.isPending ? "出题中…" : "练同类题"}
            </button>
            <button type="button" disabled={mark.isPending} onClick={() => mark.mutate(!m.mastered)}
              className={`inline-flex items-center gap-1 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-60 ${m.mastered ? "bg-[var(--surface2)]" : "bg-[var(--teal-bg)] text-[var(--teal)]"}`}>
              <Check className="h-4 w-4" aria-hidden />{m.mastered ? "取消已掌握" : "标记已掌握"}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

/* ---------------- Tutor ---------------- */

type TutorMode = "auto" | "simple" | "example" | "steps" | "quiz";
const TUTOR_MODES: { key: TutorMode; label: string; Icon: typeof Lightbulb; hint: string; autoQuestion: string }[] = [
  { key: "simple", label: "简单解释", Icon: Lightbulb, hint: "用最简单的话讲清核心", autoQuestion: "请用最简单的话解释这份资料最核心的内容。" },
  { key: "example", label: "举个例子", Icon: Sparkles, hint: "用生活例子理解知识点", autoQuestion: "请用一个贴近生活的例子讲清这份资料的核心知识点。" },
  { key: "steps", label: "分步讲解", Icon: ListOrdered, hint: "拆成步骤逐步讲", autoQuestion: "请把这份资料的核心内容分步骤讲给我听。" },
  { key: "quiz", label: "出一道题", Icon: Target, hint: "出题考考我，先别给答案", autoQuestion: "请根据这份资料出一道题考考我，先不要公布答案。" },
];

function Tutor({ materials }: { materials: Dashboard["materials"] }) {
  const qc = useQueryClient();
  const [materialId, setMaterialId] = useState<number | null>(null);
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState<TutorMode>("auto");
  const [error, setError] = useState("");
  const messages = useQuery({ queryKey: ["tutor"], queryFn: () => api.getTutor({}) });
  const ask = useMutation({
    mutationFn: (args: { q: string; m: TutorMode }) => api.askTutor({ materialId, question: args.q, mode: args.m }),
    onSuccess: () => { setQuestion(""); qc.invalidateQueries({ queryKey: ["tutor"] }); },
    onError: (e) => setError(errMsg(e)),
  });
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.data, ask.isPending]);

  const boundMaterial = materials.find((m) => m.id === materialId);
  const submit = () => {
    if (!question.trim()) { setError("先输入你的问题，或点一个快捷模式。"); return; }
    setError(""); ask.mutate({ q: question.trim(), m: mode });
  };
  const pickMode = (m: (typeof TUTOR_MODES)[number]) => {
    setMode(m.key); setError("");
    if (ask.isPending) return;
    if (question.trim()) ask.mutate({ q: question.trim(), m: m.key });
    else if (boundMaterial) ask.mutate({ q: m.autoQuestion, m: m.key });
    else setError(`已切换到「${m.label}」模式。绑定一份资料可一键提问，或直接输入你的问题。`);
  };

  return (
    <div className="pt-6">
      <h1 className="font-serif-cn text-3xl font-bold">AI 导师</h1>
      <p className="mt-1 text-sm text-[var(--dim)]">随时提问，导师会用简单的话分步骤讲清楚。绑定资料后，回答会标注资料依据。</p>
      <div className="mt-4">
        <label htmlFor="tutor-material" className="text-sm font-medium">结合资料回答（可选）</label>
        <select id="tutor-material" value={materialId ?? ""} onChange={(e) => setMaterialId(e.target.value ? Number(e.target.value) : null)}
          className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
          <option value="">不绑定资料，自由提问</option>
          {materials.map((m) => <option key={m.id} value={m.id}>{categoryLabel(m.category)} · {m.subcategory || m.subject} · {m.title}</option>)}
        </select>
        {materials.length === 0 ? (
          <p className="mt-1.5 text-xs text-[var(--dim)]">当前档案还没有资料。可以先去首页添加资料，或用「按主题生成」直接生成一份，再回来绑定提问。</p>
        ) : (
          <p className="mt-1.5 text-xs text-[var(--dim)]">共 {materials.length} 份资料可选，选一份后导师会结合它回答。</p>
        )}
        {boundMaterial && (
          <p className="mt-1.5 text-xs text-[var(--teal)]">已绑定《{boundMaterial.title}》，回答会尽量引用资料依据。</p>
        )}
      </div>

      <div className="mt-4 grid grid-cols-4 gap-2" role="group" aria-label="导师快捷模式">
        {TUTOR_MODES.map((m) => (
          <button key={m.key} type="button" onClick={() => pickMode(m)} aria-pressed={mode === m.key}
            aria-label={`${m.label}：${m.hint}`}
            className={`flex flex-col items-center gap-1 rounded-2xl px-1 py-3 text-sm font-medium transition-colors ${
              mode === m.key ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)] text-[var(--dim)]"}`}>
            <m.Icon className="h-5 w-5" aria-hidden />{m.label}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-[var(--dim)]">
        {mode === "auto" ? "点快捷模式可直接提问；输入问题后点模式，则按该方式回答你的问题。" : `当前模式：${TUTOR_MODES.find((m) => m.key === mode)?.label}。`}
      </p>

      <div className="mt-5 space-y-3" aria-live="polite">
        {messages.isPending && <p className="py-8 text-center text-[var(--dim)]"><Spinner label="加载对话…" /></p>}
        {messages.data?.messages.length === 0 && !ask.isPending && (
          <div className="rounded-[var(--radius)] bg-[var(--surface)] p-5 text-sm leading-relaxed text-[var(--dim)]">
            <p className="font-medium text-[var(--text)]">可以这样问：</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>用最简单的话解释一下这个知识点，并举个例子</li>
              <li>这道题我为什么会做错？一步步讲给我听</li>
              <li>帮我把这一章整理成考试前必背的要点</li>
            </ul>
          </div>
        )}
        {messages.data?.messages.map((msg) => (
          <div key={msg.id} className={msg.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-3 leading-relaxed ${
              msg.role === "user" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)]"}`}>
              {msg.content.replace(/\*\*/g, "").replace(/^#{1,4}\s/gm, "").replace(/^>\s?/gm, "")}
            </div>
          </div>
        ))}
        {ask.isPending && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-[var(--surface)] px-4 py-3 text-[var(--dim)]"><Spinner label="导师思考中…" /></div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {error && <div className="mt-3"><ErrorNote text={error} /></div>}
      <form className="sticky bottom-24 mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label htmlFor="tutor-q" className="sr-only">向 AI 导师提问</label>
        <textarea id="tutor-q" {...FIELDS.askTutor.question} value={question} onChange={(e) => setQuestion(e.target.value)}
          rows={2} placeholder={mode === "quiz" ? "想考哪个知识点？或直接点「出一道题」…" : "输入你的问题…"}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
          className="flex-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 shadow-sm" />
        <button type="submit" disabled={ask.isPending}
          className="self-end rounded-full bg-[var(--accent)] px-5 py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
          {ask.isPending ? "…" : "提问"}
        </button>
      </form>
    </div>
  );
}

/* ---------------- Progress ---------------- */

function Progress({ data, loading, go }: { data?: Dashboard; loading: boolean; go: (v: View) => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const weakGen = useMutation({
    mutationFn: (topic: string) => api.generateQuestions({
      materialId: data?.weakTopics.find((t) => t.topic === topic)?.materialId ?? data?.weakTopics[0]?.materialId ?? null,
      kind: "weak_focus", count: 8, topic, difficulty: "混合", types: "mixed",
    }),
    onSuccess: ({ setId }) => { qc.invalidateQueries(); go({ name: "quiz", setId }); },
    onError: (e) => setError(errMsg(e)),
  });

  const last7 = useMemo(() => {
    const days: { label: string; count: number; isToday: boolean }[] = [];
    const counts = new Map<string, number>();
    for (const iso of data?.activityAt ?? []) {
      const d = new Date(iso);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      days.push({ label: i === 0 ? "今天" : `${d.getMonth() + 1}/${d.getDate()}`, count: counts.get(key) ?? 0, isToday: i === 0 });
    }
    return days;
  }, [data]);

  if (loading) return <p className="py-16 text-center text-[var(--dim)]"><Spinner label="加载进度…" /></p>;
  if (!data) return <p className="py-16 text-center text-[var(--coral)]">加载失败，请返回首页重试。</p>;
  const maxDay = Math.max(1, ...last7.map((d) => d.count));
  const activeDays = new Set(data.activityAt.map((iso) => new Date(iso).toDateString())).size;
  const trend = data.dailyTrend;
  const subjectStats = categoryFilter === "all" ? data.subjectStats : data.subjectStats.filter((s) => s.category === categoryFilter);
  const weakTopics = categoryFilter === "all" ? data.weakTopics : data.weakTopics.filter((t) => t.category === categoryFilter);
  const trendWithData = trend.filter((d) => d.accuracy !== null);
  const masteryLabels = ["刚接触", "有点印象", "比较熟悉", "已掌握"];
  const masteryColors = ["bg-[var(--coral)]", "bg-[var(--amber)]", "bg-[var(--teal)]", "bg-[var(--accent)]"];
  const cardTotal = Math.max(1, data.stats.cardCount);

  return (
    <div className="pt-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-serif-cn text-3xl font-bold">学习进度</h1>
        <ShareButton target={{ kind: "progress", refId: 0, title: "学习进度报告" }} label="分享进度报告" />
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-3">
        {[
          { v: data.stats.accuracy === null ? "—" : `${data.stats.accuracy}%`, l: `总正确率（${data.stats.correctCount}/${data.stats.attemptCount} 题）` },
          { v: `${data.stats.studyMinutes} 分钟`, l: "累计学习时长" },
          { v: `${data.stats.masteredCards}/${data.stats.cardCount}`, l: `已掌握记忆卡片 · 今日到期 ${data.stats.dueCardCount} 张` },
          { v: `${activeDays} 天`, l: "累计学习天数" },
        ].map((s) => (
          <div key={s.l} className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
            <dd className="font-serif-cn text-2xl font-bold">{s.v}</dd>
            <dt className="mt-1 text-sm text-[var(--dim)]">{s.l}</dt>
          </div>
        ))}
      </dl>

      <section className="mt-5 rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="听力与口语进度">
        <h2 className="font-serif-cn flex items-center gap-2 text-lg font-bold"><Headphones className="h-5 w-5 text-[var(--teal)]" aria-hidden />听力与口语</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
          {[
            { v: String(data.audioStats.listeningCount), l: "听力材料" },
            { v: data.audioStats.listeningAccuracy === null ? "—" : `${data.audioStats.listeningAccuracy}%`, l: `听力正确率（${data.audioStats.listeningAttemptCount} 题）` },
            { v: String(data.audioStats.speakingCount), l: "口语练习次数" },
            { v: data.audioStats.lastSpeakingScore || "—", l: "最近口语预估分" },
          ].map((s) => (
            <div key={s.l} className="rounded-xl bg-[var(--surface2)] px-2 py-3">
              <dd className="font-bold">{s.v}</dd><dt className="mt-0.5 text-xs text-[var(--dim)]">{s.l}</dt>
            </div>
          ))}
        </dl>
        {data.audioStats.recentSpeaking.length > 0 && (
          <ul className="mt-3 space-y-1.5 text-sm">
            {data.audioStats.recentSpeaking.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-2">
                <span>{categoryLabel(r.category)} · {r.template} · {fmtDate(r.createdAt)}</span>
                <span className="font-medium">{r.scoreLabel}{r.wpm ? ` · ${r.wpm} WPM` : ""}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button type="button" onClick={() => go({ name: "audio", tab: "listening" })} className="rounded-full bg-[var(--accent)] py-2.5 font-semibold text-[var(--on-accent)]">练听力</button>
          <button type="button" onClick={() => go({ name: "audio", tab: "speaking" })} className="rounded-full bg-[var(--surface2)] py-2.5 font-semibold">练口语</button>
        </div>
      </section>

      <section className="mt-5 rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="写作进度">
        <h2 className="font-serif-cn flex items-center gap-2 text-lg font-bold"><PenLine className="h-5 w-5 text-[var(--teal)]" aria-hidden />写作批改</h2>
        {data.writingStats.count === 0 ? (
          <p className="mt-2 text-sm text-[var(--dim)]">还没有批改记录。写一篇雅思/托福/四六级/高考/AP 作文，这里会追踪预估分趋势、高频错误和最弱维度。</p>
        ) : (
          <>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
              {[
                { v: String(data.writingStats.count), l: "已批改篇数" },
                { v: data.writingStats.lastScoreLabel || "—", l: "最近预估分（AI）" },
                { v: data.writingStats.topErrors[0]?.tag ?? "—", l: `最高频错误${data.writingStats.topErrors[0] ? `（${data.writingStats.topErrors[0].count} 次）` : ""}` },
                { v: data.writingStats.weakDimensions[0]?.name ?? "—", l: "最弱评分维度" },
              ].map((s) => (
                <div key={s.l} className="rounded-xl bg-[var(--surface2)] px-2 py-3">
                  <dd className="truncate font-bold" title={s.v}>{s.v}</dd><dt className="mt-0.5 text-xs text-[var(--dim)]">{s.l}</dt>
                </div>
              ))}
            </dl>
            {data.writingStats.recent.length > 1 && (
              <div className="mt-4">
                <p className="text-sm font-medium">预估分趋势（按满分比例）</p>
                <div className="mt-2 flex h-24 items-end gap-1.5">
                  {[...data.writingStats.recent].reverse().map((r) => (
                    <div key={r.id} className="flex flex-1 flex-col items-center gap-1"
                      title={`${r.templateLabel} ${fmtDate(r.createdAt)}：预估 ${r.scoreLabel}，${r.wordCount} 词/字，批注 ${r.errorCount} 处`}>
                      <span className="text-[10px] font-semibold">{r.scoreRatio !== null ? Math.round(r.scoreRatio * 100) : ""}</span>
                      <div className="w-full rounded-t-md bg-[var(--teal)]" style={{ height: `${Math.max(6, (r.scoreRatio ?? 0) * 64)}px` }}
                        role="img" aria-label={`${r.templateLabel} 预估 ${r.scoreLabel}`} />
                      <span className="text-[10px] text-[var(--dim)]">{fmtDate(r.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {data.writingStats.topErrors.length > 0 && (
              <p className="mt-3 text-sm text-[var(--dim)]">
                高频错误：{data.writingStats.topErrors.map((e) => `${e.tag} ×${e.count}`).join(" · ")}
              </p>
            )}
            {data.writingStats.weakDimensions.length > 0 && (
              <ul className="mt-2 space-y-1.5 text-sm">
                {data.writingStats.weakDimensions.map((d) => (
                  <li key={d.name} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate">{d.name}</span>
                    <span className="h-2 w-24 overflow-hidden rounded-full bg-[var(--surface2)]">
                      <span className={`block h-full ${d.avgRatio >= 75 ? "bg-[var(--teal)]" : d.avgRatio >= 55 ? "bg-[var(--amber)]" : "bg-[var(--coral)]"}`} style={{ width: `${d.avgRatio}%` }} />
                    </span>
                    <span className="font-semibold">{d.avgRatio}%</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <button type="button" onClick={() => go({ name: "writing" })} className="mt-4 w-full rounded-full bg-[var(--accent)] py-2.5 font-semibold text-[var(--on-accent)]">
          {data.writingStats.count === 0 ? "开始第一篇写作批改" : "继续写作 / 写第二稿"}
        </button>
      </section>

      <section className="mt-5 rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="按考试类别查看进度">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif-cn text-lg font-bold">按考试类别</h2>
          <label className="sr-only" htmlFor="progress-category">选择要查看的考试类别</label>
          <select id="progress-category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm font-medium">
            <option value="all">全部类别</option>
            {data.categoryStats.map((c) => <option key={c.category} value={c.category}>{categoryLabel(c.category)}</option>)}
          </select>
        </div>
        {data.categoryStats.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--dim)]">还没有资料。添加 AP、托福、雅思、四六级等类别资料后，这里会分开统计。</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {data.categoryStats.map((c) => (
              <li key={c.category}>
                <button type="button" aria-pressed={categoryFilter === c.category}
                  onClick={() => setCategoryFilter(categoryFilter === c.category ? "all" : c.category)}
                  className="w-full text-left" aria-label={`查看${categoryLabel(c.category)}的科目与薄弱点`}>
                  <span className="flex flex-wrap justify-between gap-2 text-sm">
                    <span className="font-semibold">{categoryLabel(c.category)}</span>
                    <span className="text-[var(--dim)]">
                      {c.materialCount} 份资料 · 到期卡片 {c.dueCardCount} · 错题 {c.mistakeCount}
                      {c.accuracy !== null ? ` · 正确率 ${c.accuracy}%（${c.correctCount}/${c.attemptCount}）` : " · 未答题"}
                    </span>
                  </span>
                  <span className="mt-1 block h-2 overflow-hidden rounded-full bg-[var(--surface2)]">
                    <span className={`block h-full ${c.accuracy === null ? "bg-[var(--surface2)]" : c.accuracy >= 80 ? "bg-[var(--teal)]" : c.accuracy >= 60 ? "bg-[var(--amber)]" : "bg-[var(--coral)]"}`}
                      style={{ width: `${c.accuracy ?? 0}%` }} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {categoryFilter !== "all" && <p className="mt-2 text-xs text-[var(--dim)]">下方科目正确率与薄弱知识点已按「{categoryLabel(categoryFilter)}」筛选。</p>}
      </section>

      <section className="mt-5 rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="最近十四天正确率趋势">
        <h2 className="font-serif-cn text-lg font-bold">正确率趋势（近 14 天）</h2>
        {trendWithData.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--dim)]">还没有答题记录。做一组练习后，这里会画出你的正确率变化。</p>
        ) : (
          <>
            <div className="mt-4 flex h-32 items-end gap-1">
              {trend.map((d) => (
                <div key={d.date} className="flex flex-1 flex-col items-center gap-1.5"
                  title={`${d.date}：${d.total ? `${d.correct}/${d.total} 题，正确率 ${d.accuracy}%` : "未答题"}`}>
                  <span className="text-[10px] font-semibold">{d.accuracy !== null ? `${d.accuracy}` : ""}</span>
                  <div className={`w-full rounded-t-md ${d.accuracy === null ? "bg-[var(--surface2)]" : d.accuracy >= 80 ? "bg-[var(--teal)]" : d.accuracy >= 60 ? "bg-[var(--amber)]" : "bg-[var(--coral)]"}`}
                    style={{ height: `${d.accuracy === null ? 6 : Math.max(10, (d.accuracy / 100) * 84)}px` }}
                    role="img" aria-label={`${d.date} ${d.total ? `答 ${d.total} 题，正确率 ${d.accuracy}%` : "未答题"}`} />
                  <span className="text-[10px] text-[var(--dim)]">{d.date.slice(8)}日</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">柱高为当天正确率（%），颜色越绿越稳。把鼠标或手指停在柱子上可看题量。</p>
          </>
        )}
      </section>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="最近七天学习活动">
          <h2 className="font-serif-cn text-lg font-bold">最近 7 天活跃度</h2>
          <div className="mt-4 flex h-28 items-end gap-2">
            {last7.map((d) => (
              <div key={d.label} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="text-xs font-semibold">{d.count || ""}</span>
                <div className={`w-full rounded-t-md ${d.isToday ? "bg-[var(--teal)]" : "bg-[var(--surface2)]"}`}
                  style={{ height: `${Math.max(6, (d.count / maxDay) * 72)}px` }}
                  role="img" aria-label={`${d.label} 学习 ${d.count} 次`} />
                <span className="text-xs text-[var(--dim)]">{d.label}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-[var(--dim)]">柱高表示当天答题与复习次数。</p>
        </section>

        <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="记忆卡片掌握度分布">
          <h2 className="font-serif-cn text-lg font-bold">卡片掌握度</h2>
          {data.stats.cardCount === 0 ? (
            <p className="mt-2 text-sm text-[var(--dim)]">还没有记忆卡片。添加资料后会自动生成。</p>
          ) : (
            <>
              <div className="mt-4 flex h-4 overflow-hidden rounded-full bg-[var(--surface2)]" role="img"
                aria-label={masteryLabels.map((l, i) => `${l} ${data.masteryDist[i] ?? 0} 张`).join("，")}>
                {data.masteryDist.map((n, i) => n > 0 && (
                  <div key={i} className={masteryColors[i]} style={{ width: `${(n / cardTotal) * 100}%` }} />
                ))}
              </div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {masteryLabels.map((l, i) => (
                  <li key={l} className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-sm ${masteryColors[i]}`} aria-hidden />
                    <span className="flex-1">{l}</span>
                    <span className="font-semibold">{data.masteryDist[i] ?? 0} 张</span>
                    <span className="text-[var(--dim)]">{Math.round(((data.masteryDist[i] ?? 0) / cardTotal) * 100)}%</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 inline-flex items-center gap-1 text-xs text-[var(--dim)]">
                <AlarmClock className="h-3.5 w-3.5" aria-hidden />今日到期 {data.stats.dueCardCount} 张，复习后间隔会自动拉长。
              </p>
            </>
          )}
        </section>
      </div>

      {subjectStats.length > 0 && (
        <section className="mt-5 rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="各科目正确率">
          <h2 className="font-serif-cn text-lg font-bold">各科目正确率（弱的在前）</h2>
          <ul className="mt-3 space-y-3">
            {subjectStats.map((s) => (
              <li key={`${s.category}-${s.subject}`}>
                <div className="flex justify-between text-sm">
                  <span className="font-medium">{categoryFilter === "all" ? `${categoryLabel(s.category)} · ${s.subject}` : s.subject}</span>
                  <span className="text-[var(--dim)]">{s.correct}/{s.total} · {s.accuracy}%</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar" aria-valuenow={s.accuracy} aria-valuemax={100} aria-label={`${s.subject}正确率 ${s.accuracy}%`}>
                  <div className={`h-full ${s.accuracy >= 80 ? "bg-[var(--teal)]" : s.accuracy >= 60 ? "bg-[var(--amber)]" : "bg-[var(--coral)]"}`} style={{ width: `${s.accuracy}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-5 rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="薄弱知识点排序">
        <h2 className="font-serif-cn flex items-center gap-2 text-lg font-bold">
          <Flame className="h-5 w-5 text-[var(--amber)]" aria-hidden />薄弱知识点（按错题数排序）
        </h2>
        {weakTopics.length === 0 ? (
          <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
            {data.stats.attemptCount === 0 ? "还没有答题记录。做一组练习后，这里会分析你的薄弱知识点。" : categoryFilter !== "all" ? `「${categoryLabel(categoryFilter)}」暂时没有答错的知识点。` : "暂时没有答错的知识点，继续保持。"}
          </p>
        ) : (
          <>
            <ol className="mt-3 space-y-3">
              {weakTopics.map((t, i) => (
                <li key={`${t.subject}-${t.topic}`}>
                  <div className="flex items-center gap-3">
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${i === 0 ? "bg-[var(--coral-bg)] text-[var(--coral)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{t.topic}</span>
                      <span className="block text-xs text-[var(--dim)]">{categoryLabel(t.category)} · {t.subject} · 错 {t.wrong}/{t.total} 题 · 正确率 {t.accuracy}%</span>
                    </span>
                    <button type="button" disabled={weakGen.isPending} onClick={() => { setError(""); weakGen.mutate(t.topic); }}
                      aria-label={`针对「${t.topic}」生成强化练习`}
                      className="shrink-0 rounded-full bg-[var(--surface2)] px-3.5 py-1.5 text-sm font-semibold disabled:opacity-60">
                      {weakGen.isPending ? "出题中…" : "强化"}
                    </button>
                  </div>
                  <div className="ml-10 mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar"
                    aria-valuenow={t.accuracy} aria-valuemax={100} aria-label={`${t.topic}正确率 ${t.accuracy}%`}>
                    <div className={`h-full ${t.accuracy >= 80 ? "bg-[var(--teal)]" : t.accuracy >= 60 ? "bg-[var(--amber)]" : "bg-[var(--coral)]"}`} style={{ width: `${t.accuracy}%` }} />
                  </div>
                </li>
              ))}
            </ol>
            {error && <div className="mt-3"><ErrorNote text={error} /></div>}
            <button type="button" disabled={weakGen.isPending} onClick={() => { setError(""); weakGen.mutate(""); }}
              className="mt-4 w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
              {weakGen.isPending ? <Spinner label="AI 出题中…" /> : "针对全部薄弱点来一组强化练习"}
            </button>
          </>
        )}
      </section>

      {data.recentSets.length > 0 && (
        <section className="mt-5" aria-label="练习成绩记录">
          <h2 className="font-serif-cn text-lg font-bold">练习成绩</h2>
          <ul className="mt-2 divide-y divide-[var(--border)] rounded-[var(--radius)] bg-[var(--surface)] px-4">
            {data.recentSets.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => go({ name: "quiz", setId: s.id })} className="flex w-full items-center justify-between gap-3 py-3 text-left">
                  <span><span className="font-medium">{s.title}</span>
                    <span className="block text-xs text-[var(--dim)]">{categoryLabel(s.category)} · {s.subject} · {KIND_LABEL[s.kind] ?? s.kind} · {fmtDate(s.createdAt)}</span></span>
                  <span className="shrink-0 font-semibold">{s.answeredCount ? `${s.correctCount}/${s.answeredCount}` : "未作答"}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/* ---------------- Listening & Speaking ---------------- */

type ListeningDetail = ApiResponse<typeof api, "getListening">;
type ListeningResult = ApiResponse<typeof api, "submitListening">;
type SpeakingItem = ApiResponse<typeof api, "listSpeaking">["items"][number];
type SpeakingFeedback = ApiResponse<typeof api, "evaluateSpeaking">;

const SPEAKING_TEMPLATES: { category: CategoryKey; templates: string[] }[] = [
  { category: "toefl", templates: ["TOEFL Independent Speaking", "TOEFL Integrated Speaking（阅读+听力综合）", "TOEFL Campus Situation 综合口语"] },
  { category: "ielts", templates: ["IELTS Speaking Part 1", "IELTS Speaking Part 2（话题卡）", "IELTS Speaking Part 3"] },
  { category: "cet4", templates: ["CET-4 口语 · 自我介绍与问答", "CET-4 口语 · 双人讨论", "CET-4 口语 · 图片描述"] },
  { category: "cet6", templates: ["CET-6 口语 · 观点陈述", "CET-6 口语 · 双人讨论", "CET-6 口语 · 图片描述"] },
  { category: "ap", templates: ["AP Spanish/French 模拟对话", "AP 语言类 · 文化比较口头报告", "AP English · 观点口头论述"] },
  { category: "gaokao", templates: ["高考英语口语 · 朗读与问答", "高考英语口语 · 情景表达"] },
  { category: "custom", templates: ["日常口语对话", "自定义题目"] },
];

function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);
  return voices;
}

function pickVoice(voices: SpeechSynthesisVoice[], lang: string, speakerIdx: number): SpeechSynthesisVoice | undefined {
  const pool = voices.filter((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase().slice(0, 5)))
    .concat(voices.filter((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2))));
  const unique = [...new Map(pool.map((v) => [v.name, v])).values()];
  if (!unique.length) return undefined;
  return unique[speakerIdx % unique.length];
}

function useTtsPlayer(lines: { speaker: string; text: string }[], lang: string) {
  const voices = useVoices();
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [rate, setRate] = useState(1);
  const [accent, setAccent] = useState(lang === "en-GB" ? "en-GB" : lang === "zh-CN" ? "zh-CN" : "en-US");
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [finishedCount, setFinishedCount] = useState(0);
  const stateRef = useRef({ idx: -1, cancelled: false });
  const speakers = useMemo(() => [...new Set(lines.map((l) => l.speaker))], [lines]);

  const stop = () => {
    stateRef.current.cancelled = true;
    if (supported) window.speechSynthesis.cancel();
    setPlaying(false); setPaused(false); setCurrent(-1);
  };
  useEffect(() => () => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); }, []);

  const speakLine = (idx: number, single = false) => {
    if (!supported || idx >= lines.length) {
      setPlaying(false); setPaused(false); setCurrent(-1);
      if (!single && idx >= lines.length && lines.length) setFinishedCount((c) => c + 1);
      return;
    }
    const line = lines[idx]!;
    stateRef.current.idx = idx;
    setCurrent(idx);
    const u = new SpeechSynthesisUtterance(line.text);
    u.lang = accent;
    u.rate = rate;
    const voice = pickVoice(voices, accent, Math.max(0, speakers.indexOf(line.speaker)));
    if (voice) u.voice = voice;
    u.pitch = speakers.indexOf(line.speaker) % 2 === 1 ? 0.85 : 1.05;
    u.onend = () => { if (!stateRef.current.cancelled) speakLine(single ? lines.length : idx + 1, single); };
    u.onerror = () => { if (!stateRef.current.cancelled) speakLine(single ? lines.length : idx + 1, single); };
    window.speechSynthesis.speak(u);
  };

  const playAll = () => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    stateRef.current.cancelled = false;
    setPlaying(true); setPaused(false);
    speakLine(0);
  };
  const playSingle = (idx: number) => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    stateRef.current.cancelled = false;
    setPlaying(true); setPaused(false);
    speakLine(idx, true);
  };
  const pause = () => { if (supported) { window.speechSynthesis.pause(); setPaused(true); } };
  const resume = () => { if (supported) { window.speechSynthesis.resume(); setPaused(false); } };

  const accentVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(accent.toLowerCase().slice(0, 5)));
  return { supported, voices, accentVoices, rate, setRate, accent, setAccent, playing, paused, current, finishedCount, playAll, playSingle, pause, resume, stop };
}

type RecorderState = {
  supported: boolean; recording: boolean; seconds: number; error: string;
  blob: Blob | null; url: string | null;
  start: () => Promise<boolean>; stop: () => void; reset: () => void;
};

function useRecorder(onChunk?: (final: boolean) => void): RecorderState {
  const supported = typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedRef = useRef(0);

  const cleanupTimer = () => { if (timerRef.current) { window.clearInterval(timerRef.current); timerRef.current = null; } };
  const reset = () => {
    if (url) URL.revokeObjectURL(url);
    setBlob(null); setUrl(null); setSeconds(0); setError("");
  };
  const start = async () => {
    setError("");
    if (!supported) { setError("当前浏览器不支持录音（需要麦克风权限与 MediaRecorder）。请换 Chrome / Edge / Safari 最新版，或手动输入转写文字评分。"); return false; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        cleanupTimer();
        setRecording(false);
        const b = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        if (b.size < 1000) { setError("录音太短或为空，请重新录制。"); return; }
        setBlob(b);
        setUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(b); });
        onChunk?.(true);
      };
      recRef.current = rec;
      reset();
      startedRef.current = Date.now();
      rec.start(250);
      setRecording(true);
      timerRef.current = window.setInterval(() => setSeconds(Math.round((Date.now() - startedRef.current) / 1000)), 250);
      return true;
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      setError(name === "NotAllowedError" || name === "SecurityError"
        ? "麦克风权限被拒绝。请在浏览器地址栏/站点设置中允许麦克风后重试；也可以先手动输入转写文字评分。"
        : name === "NotFoundError" ? "没有检测到麦克风设备，请连接麦克风后重试。"
        : "无法启动录音，请检查麦克风与浏览器权限后重试。");
      return false;
    }
  };
  const stop = () => { if (recRef.current && recRef.current.state !== "inactive") recRef.current.stop(); };
  useEffect(() => () => { cleanupTimer(); if (recRef.current?.state === "recording") recRef.current.stop(); }, []);
  return { supported, recording, seconds, error, blob, url, start, stop, reset };
}

const fmtClock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

function AudioView({ initialTab, materialId, listeningId, materials, go }: {
  initialTab: "listening" | "speaking"; materialId?: number; listeningId?: number;
  materials: Dashboard["materials"]; go: (v: View) => void;
}) {
  const [tab, setTab] = useState(initialTab);
  return (
    <div className="pt-6">
      <h1 className="font-serif-cn text-3xl font-bold">听力与口语</h1>
      <p className="mt-1 text-sm text-[var(--dim)]">真实音频播放答题、真实录音转写评分；结果进入错题本、薄弱点与进度。</p>
      <div className="mt-4 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface2)] p-1" role="tablist" aria-label="听力或口语">
        {([["listening", "听力练习"], ["speaking", "口语练习"]] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 font-semibold ${tab === key ? "bg-[var(--surface)] shadow-sm" : "text-[var(--dim)]"}`}>
            {key === "listening" ? <Headphones className="h-4 w-4" aria-hidden /> : <Mic className="h-4 w-4" aria-hidden />}{label}
          </button>
        ))}
      </div>
      {tab === "listening"
        ? <ListeningPanel materialId={materialId} listeningId={listeningId} materials={materials} go={go} />
        : <SpeakingPanel materialId={materialId} materials={materials} />}
    </div>
  );
}

function ListeningPanel({ materialId, listeningId, materials, go }: {
  materialId?: number; listeningId?: number; materials: Dashboard["materials"]; go: (v: View) => void;
}) {
  const qc = useQueryClient();
  const bound = materials.find((m) => m.id === materialId);
  const [category, setCategory] = useState<CategoryKey>((bound?.category as CategoryKey) ?? "toefl");
  const [subcategory, setSubcategory] = useState(bound?.subcategory ?? "Listening");
  const [scenario, setScenario] = useState<"对话" | "讲座" | "新闻/公告" | "学术讨论" | "访谈" | "日常场景">("对话");
  const [difficulty, setDifficulty] = useState<"基础" | "中等" | "挑战">("中等");
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState(5);
  const [language, setLanguage] = useState<"en-US" | "en-GB" | "zh-CN">("en-US");
  const [bindMaterial, setBindMaterial] = useState<number | null>(materialId ?? null);
  const [error, setError] = useState("");
  const [activeId, setActiveId] = useState<number | null>(listeningId ?? null);
  const [showUpload, setShowUpload] = useState(false);
  const [showTopic, setShowTopic] = useState(false);

  const list = useQuery({ queryKey: ["listening-list"], queryFn: () => api.listListening({}) });
  const gen = useMutation({
    mutationFn: () => api.generateListening({
      materialId: bindMaterial, category, subcategory: subcategory.trim(), scenario, difficulty,
      topic: topic.trim(), count, language,
    }),
    onSuccess: ({ listeningId: id }) => { qc.invalidateQueries(); setActiveId(id); setError(""); },
    onError: (e) => setError(errMsg(e)),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteListening({ id }),
    onSuccess: () => { qc.invalidateQueries(); setActiveId(null); },
    onError: (e) => setError(errMsg(e)),
  });

  if (activeId !== null) {
    return <ListeningRunner key={activeId} id={activeId} onBack={() => setActiveId(null)} go={go} />;
  }

  return (
    <div className="mt-5 space-y-5">
      <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="生成听力练习">
        <h2 className="font-serif-cn flex items-center gap-2 text-lg font-bold"><Sparkles className="h-5 w-5 text-[var(--teal)]" aria-hidden />AI 生成听力</h2>
        <p className="mt-1 text-sm text-[var(--dim)]">按考试题型生成对话/讲座等材料，浏览器语音分角色朗读；答题前不显示听力稿。</p>
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="lis-material" className="text-sm font-medium">绑定已有资料（可选）</label>
            <select id="lis-material" value={bindMaterial ?? ""} onChange={(e) => {
              const v = e.target.value ? Number(e.target.value) : null;
              setBindMaterial(v);
              const m = materials.find((x) => x.id === v);
              if (m) { setCategory(m.category as CategoryKey); setSubcategory(m.subcategory || m.subject); }
            }} className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
              <option value="">不绑定，按类别与主题生成</option>
              {materials.map((m) => <option key={m.id} value={m.id}>{categoryLabel(m.category)} · {m.title}</option>)}
            </select>
          </div>
          <div>
            <span className="text-sm font-medium" id="lis-cat-label">考试类别</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-labelledby="lis-cat-label">
              {CATEGORIES.map((c) => (
                <button key={c.key} type="button" aria-pressed={category === c.key}
                  onClick={() => { setCategory(c.key); setSubcategory(c.subs.find((s) => /listening|听力/i.test(s)) ?? c.subs[0] ?? ""); }}
                  className={`rounded-full px-3 py-1.5 text-[13px] ${category === c.key ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>{c.label}</button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="lis-sub" className="text-sm font-medium">具体考试 / 技能</label>
              <input id="lis-sub" {...FIELDS.generateListening.subcategory} value={subcategory} onChange={(e) => setSubcategory(e.target.value)}
                list="lis-sub-options" placeholder="例如：Listening / 听力" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
              <datalist id="lis-sub-options">{categoryOf(category).subs.map((s) => <option key={s} value={s} />)}</datalist>
            </div>
            <div>
              <label htmlFor="lis-topic" className="text-sm font-medium">主题（可选）</label>
              <input id="lis-topic" {...FIELDS.generateListening.topic} value={topic} onChange={(e) => setTopic(e.target.value)}
                placeholder="例如：校园选课 / 气候变化讲座" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
            </div>
            <div>
              <label htmlFor="lis-scenario" className="text-sm font-medium">材料类型</label>
              <select id="lis-scenario" value={scenario} onChange={(e) => setScenario(e.target.value as typeof scenario)}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
                {["对话", "讲座", "新闻/公告", "学术讨论", "访谈", "日常场景"].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="lis-diff" className="text-sm font-medium">难度</label>
                <select id="lis-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2.5">
                  {["基础", "中等", "挑战"].map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="lis-count" className="text-sm font-medium">题量</label>
                <select id="lis-count" value={count} onChange={(e) => setCount(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2.5">
                  {[3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n} 题</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="lis-lang" className="text-sm font-medium">语言/口音</label>
                <select id="lis-lang" value={language} onChange={(e) => setLanguage(e.target.value as typeof language)}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2.5">
                  <option value="en-US">美音</option><option value="en-GB">英音</option><option value="zh-CN">中文</option>
                </select>
              </div>
            </div>
          </div>
          {error && <ErrorNote text={error} />}
          <button type="button" disabled={gen.isPending} onClick={() => { setError(""); gen.mutate(); }}
            className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
            {gen.isPending ? <Spinner label="AI 生成听力材料与题目中…" /> : "生成听力并开始播放"}
          </button>
        </div>
      </section>

      <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="上传自己的音频">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-serif-cn flex items-center gap-2 text-lg font-bold"><Upload className="h-5 w-5 text-[var(--teal)]" aria-hidden />上传自己的音频</h2>
          <button type="button" aria-expanded={showUpload} onClick={() => setShowUpload((v) => !v)}
            className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-semibold">{showUpload ? "收起" : "展开"}</button>
        </div>
        {showUpload && <ListeningUpload category={category} subcategory={subcategory} onCreated={(id) => { qc.invalidateQueries(); setActiveId(id); }} />}
      </section>

      <section aria-label="已保存的听力">
        <h2 className="font-serif-cn text-lg font-bold">我的听力练习</h2>
        {list.isPending ? <p className="mt-3 text-[var(--dim)]"><Spinner label="加载中…" /></p>
          : !list.data?.items.length ? <p className="mt-2 text-sm text-[var(--dim)]">还没有听力练习。生成一段，或上传自己的音频开始。</p>
          : (
            <ul className="mt-3 space-y-2">
              {list.data.items.map((it) => (
                <li key={it.id} className="flex items-center gap-2 rounded-[var(--radius)] bg-[var(--surface)] p-4">
                  <button type="button" onClick={() => setActiveId(it.id)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate font-semibold">{it.title}</span>
                    <span className="mt-0.5 block text-xs text-[var(--dim)]">
                      {categoryLabel(it.category)}{it.subcategory ? ` · ${it.subcategory}` : ""} · {it.scenario} · {it.difficulty}
                      {it.source === "uploaded" ? " · 自备音频" : ""} · {it.questionCount ? `${it.questionCount} 题` : "无题目（未提供听力稿）"}
                      {it.answeredCount ? ` · 上次 ${it.correctCount}/${it.answeredCount} 对` : ""} · {fmtDate(it.createdAt)}
                    </span>
                  </button>
                  <ShareButton target={{ kind: "listening", refId: it.id, title: it.title }} label="分享" className="shrink-0" />
                  <button type="button" aria-label={`删除听力 ${it.title}`} disabled={del.isPending} onClick={() => del.mutate(it.id)}
                    className="shrink-0 rounded-full bg-[var(--surface2)] p-2.5 text-[var(--coral)]"><Trash2 className="h-4 w-4" aria-hidden /></button>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}

function ListeningUpload({ category, subcategory, onCreated }: { category: CategoryKey; subcategory: string; onCreated: (id: number) => void }) {
  const [title, setTitle] = useState("");
  const [transcript, setTranscript] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const create = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("请选择音频文件。");
      if (file.size > 25 * 1024 * 1024) throw new Error("音频文件太大了（上限 25MB），请压缩或剪辑后再传。");
      if (!title.trim()) throw new Error("请填写听力标题。");
      const { dataBase64, mimeType } = await fileToBase64(file);
      return api.createListeningUpload({
        title: title.trim(), category, subcategory: subcategory.trim(), transcript: transcript.trim(), count: 5,
        audio: { dataBase64, mimeType: mimeType || file.type, name: file.name },
      });
    },
    onSuccess: ({ listeningId, hasQuestions }) => {
      setNotice(hasQuestions ? "已根据听力稿生成题目。" : "已保存音频。未提供听力稿，因此没有题目。");
      onCreated(listeningId);
    },
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <div className="mt-4 space-y-3">
      <p className="text-sm text-[var(--dim)]">平台暂不支持服务端音频转写：粘贴听力稿后 AI 会据此出题并支持逐句精听；不粘贴则只能播放练习、没有题目，不会假装已转写。</p>
      <div>
        <label htmlFor="up-lis-title" className="text-sm font-medium">标题</label>
        <input id="up-lis-title" {...FIELDS.createListeningUpload.title} value={title} onChange={(e) => setTitle(e.target.value)}
          placeholder="例如：CET-4 2024 年 6 月听力" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
      </div>
      <div>
        <label htmlFor="up-lis-file" className="text-sm font-medium">音频文件（mp3 / m4a / wav，最大 25MB）</label>
        <input id="up-lis-file" type="file" accept="audio/*" aria-label="选择音频文件"
          onChange={(e: ChangeEvent<HTMLInputElement>) => setFile(e.target.files?.[0] ?? null)}
          className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
        {file && <p className="mt-1 text-xs text-[var(--dim)]">{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</p>}
      </div>
      <div>
        <label htmlFor="up-lis-transcript" className="text-sm font-medium">听力稿（可选，有稿才能出题与精听）</label>
        <textarea id="up-lis-transcript" {...FIELDS.createListeningUpload.transcript} value={transcript} onChange={(e) => setTranscript(e.target.value)}
          rows={5} placeholder="粘贴这段音频的文字稿…" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
      </div>
      {error && <ErrorNote text={error} />}
      {notice && <p className="text-sm text-[var(--teal)]">{notice}</p>}
      <button type="button" disabled={create.isPending} onClick={() => { setError(""); create.mutate(); }}
        className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
        {create.isPending ? <Spinner label="保存音频中…" /> : "保存并开始练习"}
      </button>
    </div>
  );
}

function ListeningRunner({ id, onBack, go }: { id: number; onBack: () => void; go: (v: View) => void }) {
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ["listening", id], queryFn: () => api.getListening({ id }) });
  const [mode, setMode] = useState<"practice" | "exam">("practice");
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<ListeningResult | null>(null);
  const [error, setError] = useState("");
  const [playsUsed, setPlaysUsed] = useState(0);
  const startedRef = useRef(Date.now());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioRate, setAudioRate] = useState(1);

  const d: ListeningDetail | undefined = detail.data;
  const lines = useMemo(() => d?.lines ?? [], [d]);
  const tts = useTtsPlayer(lines, d?.language ?? "en-US");
  const maxPlays = mode === "exam" ? 2 : Infinity;
  const playsLeft = maxPlays === Infinity ? null : Math.max(0, maxPlays - playsUsed - (tts.playing ? 1 : 0));

  const submit = useMutation({
    mutationFn: () => api.submitListening({
      listeningId: id,
      answers: (d?.questions ?? []).map((q) => ({ questionId: q.id, chosenIndex: answers[q.id] ?? -1 })),
      durationSec: Math.round((Date.now() - startedRef.current) / 1000),
    }),
    onSuccess: (r) => { qc.invalidateQueries(); setResult(r); tts.stop(); window.scrollTo({ top: 0 }); },
    onError: (e) => setError(errMsg(e)),
  });

  if (detail.isPending) return <p className="py-16 text-center text-[var(--dim)]"><Spinner label="加载听力…" /></p>;
  if (detail.error || !d) return (
    <div className="py-16 text-center">
      <p className="text-[var(--coral)]">{detail.error ? errMsg(detail.error) : "加载失败"}</p>
      <button type="button" onClick={onBack} className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 font-medium text-[var(--on-accent)]">返回听力列表</button>
    </div>
  );

  const startPlay = () => {
    if (playsUsed >= maxPlays) { setError("考试模式下播放次数已用完（最多 2 次）。提交后可不限次精听。"); return; }
    setError("");
    setPlaysUsed((c) => c + 1);
    tts.playAll();
  };
  const progressPct = lines.length && tts.current >= 0 ? Math.round(((tts.current + 1) / lines.length) * 100) : result ? 100 : 0;

  return (
    <div className="mt-5">
      <button type="button" onClick={() => { tts.stop(); onBack(); }} className="inline-flex items-center gap-1 text-sm text-[var(--dim)]">
        <ChevronLeft className="h-4 w-4" aria-hidden />听力列表
      </button>
      <h2 className="font-serif-cn mt-2 text-2xl font-bold leading-snug">{d.title}</h2>
      <p className="mt-1 text-sm text-[var(--dim)]">
        {categoryLabel(d.category)}{d.subcategory ? ` · ${d.subcategory}` : ""} · {d.scenario} · {d.difficulty}
        {d.source === "uploaded" ? " · 自备音频" : " · AI 生成材料，浏览器语音朗读"}
      </p>

      <section className="mt-4 rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="听力播放器">
        {!result && (
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface2)] p-1" role="group" aria-label="练习模式或考试模式">
            {([["practice", "练习模式 · 不限重播"], ["exam", "考试模式 · 最多播 2 次"]] as const).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={mode === key} onClick={() => { setMode(key); setPlaysUsed(0); }}
                className={`rounded-full px-2 py-2 text-[13px] font-semibold ${mode === key ? "bg-[var(--surface)] shadow-sm" : "text-[var(--dim)]"}`}>{label}</button>
            ))}
          </div>
        )}

        {d.audioUrl ? (
          <div>
            <audio ref={audioRef} src={d.audioUrl} controls className="w-full" aria-label={`播放音频 ${d.audioName ?? d.title}`}
              onPlay={() => { if (!result && mode === "exam") setPlaysUsed((c) => c + 1); }} />
            <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="音频语速">
              <span className="text-sm text-[var(--dim)]">语速</span>
              {[0.75, 1, 1.25].map((r) => (
                <button key={r} type="button" aria-pressed={audioRate === r}
                  onClick={() => { setAudioRate(r); if (audioRef.current) audioRef.current.playbackRate = r; }}
                  className={`rounded-full px-3 py-1.5 text-sm ${audioRate === r ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>{r}x</button>
              ))}
              {mode === "exam" && !result && <span className="text-sm text-[var(--dim)]">已播放 {playsUsed} 次（考试模式建议不超过 2 次）</span>}
            </div>
          </div>
        ) : !tts.supported ? (
          <ErrorNote text="当前浏览器不支持语音合成（speechSynthesis），无法朗读这段听力。请换 Chrome / Edge / Safari 最新版，或上传自己的音频文件练习。" />
        ) : (
          <div>
            <div className="flex items-center gap-3">
              {!tts.playing ? (
                <button type="button" onClick={startPlay} aria-label="播放听力"
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]">
                  <Play className="h-6 w-6" aria-hidden />
                </button>
              ) : tts.paused ? (
                <button type="button" onClick={tts.resume} aria-label="继续播放"
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]">
                  <Play className="h-6 w-6" aria-hidden />
                </button>
              ) : (
                <button type="button" onClick={tts.pause} aria-label="暂停播放"
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]">
                  <Pause className="h-6 w-6" aria-hidden />
                </button>
              )}
              <div className="min-w-0 flex-1">
                <div className="h-2 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100} aria-label="播放进度">
                  <div className="h-full bg-[var(--teal)] transition-all" style={{ width: `${progressPct}%` }} />
                </div>
                <p className="mt-1.5 text-sm text-[var(--dim)]">
                  {tts.playing
                    ? `${tts.paused ? "已暂停" : "正在播放"} · 第 ${Math.max(1, tts.current + 1)}/${lines.length} 句${lines[tts.current] ? ` · ${lines[tts.current]!.speaker}` : ""}`
                    : result ? "已提交，可逐句精听、听写与跟读" : "点播放开始听，答题前听力稿保持隐藏"}
                  {playsLeft !== null && !result ? ` · 考试模式还可完整播放 ${playsLeft} 次` : ""}
                </p>
              </div>
              <button type="button" onClick={() => { tts.stop(); }} aria-label="停止播放"
                className="shrink-0 rounded-full bg-[var(--surface2)] p-3"><Square className="h-4 w-4" aria-hidden /></button>
              <button type="button" onClick={startPlay} aria-label="从头重播"
                className="shrink-0 rounded-full bg-[var(--surface2)] p-3"><RotateCcw className="h-4 w-4" aria-hidden /></button>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-sm text-[var(--dim)]">语速</span>
              <span className="flex gap-1" role="group" aria-label="朗读语速">
                {[0.75, 1, 1.25].map((r) => (
                  <button key={r} type="button" aria-pressed={tts.rate === r} onClick={() => tts.setRate(r)}
                    className={`rounded-full px-3 py-1.5 text-sm ${tts.rate === r ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>{r}x</button>
                ))}
              </span>
              <span className="ml-2 text-sm text-[var(--dim)]">口音</span>
              <span className="flex gap-1" role="group" aria-label="朗读口音">
                {([["en-US", "美音"], ["en-GB", "英音"], ["zh-CN", "中文"]] as const).map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={tts.accent === key} onClick={() => tts.setAccent(key)}
                    className={`rounded-full px-3 py-1.5 text-sm ${tts.accent === key ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>{label}</button>
                ))}
              </span>
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">
              {tts.accentVoices.length
                ? `当前口音可用声音 ${tts.accentVoices.length} 个（${tts.accentVoices.slice(0, 2).map((v) => v.name).join("、")}），不同角色自动换声/变调。语速与口音在下一次播放时生效。`
                : "当前浏览器没有该口音的专用声音，将使用默认声音朗读；换 Chrome 通常有更多英音/美音可选。"}
            </p>
          </div>
        )}
        {error && <div className="mt-3"><ErrorNote text={error} /></div>}
      </section>

      {!result ? (
        <section className="mt-5" aria-label="听力题目">
          {d.questions.length === 0 ? (
            <div className="rounded-[var(--radius)] bg-[var(--surface)] p-5 text-sm leading-relaxed">
              <p className="font-semibold">这段音频没有题目</p>
              <p className="mt-1 text-[var(--dim)]">上传时未提供听力稿，平台暂不支持服务端转写，所以无法自动出题。你可以先播放练习；想出题与精听，请重新上传并粘贴听力稿。</p>
              <button type="button" onClick={onBack} className="mt-3 rounded-full bg-[var(--surface2)] px-4 py-2 font-medium">返回重新上传</button>
            </div>
          ) : (
            <>
              <ol className="space-y-4">
                {d.questions.map((q, qi) => (
                  <li key={q.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-5">
                    <p className="font-medium leading-relaxed">{qi + 1}. {q.stem}</p>
                    <p className="mt-1 text-xs text-[var(--dim)]">{q.topic} · {q.difficulty}</p>
                    <div className="mt-3 space-y-2" role="radiogroup" aria-label={`第 ${qi + 1} 题选项`}>
                      {q.options.map((opt, oi) => (
                        <button key={oi} type="button" role="radio" aria-checked={answers[q.id] === oi}
                          onClick={() => setAnswers((a) => ({ ...a, [q.id]: oi }))}
                          className={`block w-full rounded-lg border px-3.5 py-2.5 text-left ${answers[q.id] === oi ? "border-[var(--teal)] bg-[var(--teal-bg)] font-medium" : "border-[var(--border)]"}`}>
                          {"ABCD"[oi]}. {opt}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ol>
              <button type="button" disabled={submit.isPending} onClick={() => { setError(""); submit.mutate(); }}
                className="mt-5 w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
                {submit.isPending ? <Spinner label="批改中…" /> : `提交答案（已答 ${Object.keys(answers).length}/${d.questions.length}）并查看听力稿`}
              </button>
            </>
          )}
        </section>
      ) : (
        <ListeningReview result={result} tts={tts} go={go} onBack={onBack} />
      )}
    </div>
  );
}

function ListeningReview({ result, tts, go, onBack }: {
  result: ListeningResult; tts: ReturnType<typeof useTtsPlayer>; go: (v: View) => void; onBack: () => void;
}) {
  const [dictIdx, setDictIdx] = useState<number | null>(null);
  const [dictText, setDictText] = useState("");
  const [dictChecked, setDictChecked] = useState<boolean | null>(null);
  const [shadowIdx, setShadowIdx] = useState<number | null>(null);
  const shadowRec = useRecorder();
  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ").trim();
  const checkDictation = () => {
    if (dictIdx === null) return;
    const target = normalize(result.lines[dictIdx]?.text ?? "");
    const given = normalize(dictText);
    const tw = target.split(" ").filter(Boolean);
    const gw = new Set(given.split(" ").filter(Boolean));
    const hit = tw.filter((w) => gw.has(w)).length;
    setDictChecked(tw.length > 0 && hit / tw.length >= 0.85);
  };

  return (
    <div className="mt-5 space-y-5">
      <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5 text-center" aria-label="听力成绩">
        <p className="font-serif-cn text-3xl font-bold">{result.score} / {result.total}</p>
        <p className="mt-1 text-sm text-[var(--dim)]">答错的题已进入错题本与薄弱点统计。下面逐题看讲解，再逐句精听。</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => go({ name: "mistakes" })} className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-semibold">去错题本</button>
          <button type="button" onClick={onBack} className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]">再练一段听力</button>
        </div>
      </section>

      <ol className="space-y-4">
        {result.results.map((r, i) => (
          <li key={r.questionId} className="rounded-[var(--radius)] bg-[var(--surface)] p-5">
            <p className="font-medium leading-relaxed">
              {r.correct
                ? <CheckCircle2 className="mr-1.5 inline h-5 w-5 text-[var(--teal)]" aria-label="答对" />
                : <XCircle className="mr-1.5 inline h-5 w-5 text-[var(--coral)]" aria-label="答错" />}
              {i + 1}. {r.stem}
            </p>
            <ul className="mt-3 space-y-1.5 text-sm">
              {r.options.map((opt, oi) => (
                <li key={oi} className={`rounded-lg px-3 py-2 ${oi === r.answerIndex ? "bg-[var(--teal-bg)] font-medium text-[var(--teal)]" : oi === r.chosenIndex ? "bg-[var(--coral-bg)] text-[var(--coral)]" : "text-[var(--dim)]"}`}>
                  {"ABCD"[oi]}. {opt}{oi === r.answerIndex ? "（正确答案）" : oi === r.chosenIndex ? "（你的选择）" : ""}
                </li>
              ))}
            </ul>
            {r.chosenIndex === -1 && <p className="mt-2 text-sm text-[var(--coral)]">本题未作答。</p>}
            <p className="mt-3 text-sm leading-relaxed"><span className="font-semibold">讲解 · </span>{r.explanation}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]"><span className="font-semibold">为什么容易错 · </span>{r.mistakeAnalysis}</p>
          </li>
        ))}
      </ol>

      {result.keyPhrases.length > 0 && (
        <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="重点词句">
          <h3 className="font-serif-cn text-lg font-bold">重点词句</h3>
          <dl className="mt-2 divide-y divide-[var(--border)]">
            {result.keyPhrases.map((k, i) => (
              <div key={i} className="py-2.5"><dt className="font-semibold">{k.phrase}</dt><dd className="text-sm text-[var(--dim)]">{k.meaning}</dd></div>
            ))}
          </dl>
        </section>
      )}

      <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="听力稿与精听">
        <h3 className="font-serif-cn text-lg font-bold">听力稿 · 逐句精听</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">点任意一句单独播放；「听写」隐藏该句让你默写；「跟读」先听原句再录自己的声音对比。</p>
        <ol className="mt-3 space-y-2">
          {result.lines.map((line, i) => (
            <li key={i} className={`rounded-lg p-3 ${tts.current === i && tts.playing ? "bg-[var(--teal-bg)]" : "bg-[var(--surface2)]"}`}>
              <div className="flex items-start gap-2">
                <button type="button" onClick={() => tts.playSingle(i)} aria-label={`播放第 ${i + 1} 句`}
                  className="mt-0.5 shrink-0 rounded-full bg-[var(--surface)] p-2"><Volume2 className="h-4 w-4" aria-hidden /></button>
                <p className="min-w-0 flex-1 leading-relaxed">
                  <span className="font-semibold">{line.speaker}: </span>
                  {dictIdx === i && dictChecked === null ? <span className="text-[var(--dim)]">（听写中，原文已隐藏）</span> : line.text}
                </p>
              </div>
              <div className="mt-2 flex flex-wrap gap-2 pl-10">
                <button type="button" onClick={() => { setDictIdx(i); setDictText(""); setDictChecked(null); tts.playSingle(i); }}
                  className="rounded-full bg-[var(--surface)] px-3 py-1 text-xs font-semibold">听写这一句</button>
                <button type="button" onClick={() => { setShadowIdx(i); shadowRec.reset(); tts.playSingle(i); }}
                  className="rounded-full bg-[var(--surface)] px-3 py-1 text-xs font-semibold">跟读 shadowing</button>
              </div>
              {dictIdx === i && (
                <div className="mt-3 pl-10">
                  <label htmlFor={`dict-${i}`} className="sr-only">听写第 {i + 1} 句</label>
                  <textarea id={`dict-${i}`} value={dictText} onChange={(e) => setDictText(e.target.value)} rows={2}
                    placeholder="听完把这句写下来…" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2" />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => tts.playSingle(i)} className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold">再听一遍</button>
                    <button type="button" onClick={checkDictation} className="rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--on-accent)]">检查听写</button>
                    {dictChecked !== null && (
                      <span className={`text-sm font-medium ${dictChecked ? "text-[var(--teal)]" : "text-[var(--coral)]"}`} role="status">
                        {dictChecked ? "听写基本正确！" : "还有出入，对照原文再听一遍。"}
                      </span>
                    )}
                  </div>
                </div>
              )}
              {shadowIdx === i && (
                <div className="mt-3 pl-10">
                  <p className="text-sm text-[var(--dim)]">先听原句，然后点录音跟读同一句，录完回放对比节奏与连读。</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => tts.playSingle(i)} className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold">听原句</button>
                    {!shadowRec.recording ? (
                      <button type="button" onClick={() => void shadowRec.start()} className="inline-flex items-center gap-1 rounded-full bg-[var(--coral)] px-3 py-1.5 text-xs font-semibold text-white">
                        <Mic className="h-3.5 w-3.5" aria-hidden />录我的跟读
                      </button>
                    ) : (
                      <button type="button" onClick={shadowRec.stop} className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--on-accent)]">
                        <Square className="h-3.5 w-3.5" aria-hidden />停止 {fmtClock(shadowRec.seconds)}
                      </button>
                    )}
                  </div>
                  {shadowRec.error && <div className="mt-2"><ErrorNote text={shadowRec.error} /></div>}
                  {shadowRec.url && <audio src={shadowRec.url} controls className="mt-2 w-full" aria-label="回放我的跟读录音" />}
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

/* ---------------- Speaking ---------------- */

type RecognitionLike = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void;
};

function getRecognitionCtor(): (new () => RecognitionLike) | null {
  const w = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function SpeakingPanel({ materialId, materials }: { materialId?: number; materials: Dashboard["materials"] }) {
  const qc = useQueryClient();
  const bound = materials.find((m) => m.id === materialId);
  const [category, setCategory] = useState<CategoryKey>(
    SPEAKING_TEMPLATES.some((t) => t.category === bound?.category) ? (bound!.category as CategoryKey) : "ielts");
  const templates = SPEAKING_TEMPLATES.find((t) => t.category === category)?.templates ?? ["日常口语对话"];
  const [template, setTemplate] = useState(templates[1] ?? templates[0]!);
  const [topic, setTopic] = useState("");
  const [bindMaterial, setBindMaterial] = useState<number | null>(materialId ?? null);
  const [prompt, setPrompt] = useState("");
  const [cuePoints, setCuePoints] = useState<string[]>([]);
  const [prepSec, setPrepSec] = useState(30);
  const [speakSec, setSpeakSec] = useState(90);
  const [tips, setTips] = useState("");
  const [phase, setPhase] = useState<"setup" | "prep" | "ready" | "recording" | "done">("setup");
  const [countdown, setCountdown] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [transcriptSource, setTranscriptSource] = useState<"recognition" | "manual">("manual");
  const [recogNote, setRecogNote] = useState("");
  const [saveAudio, setSaveAudio] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState<SpeakingFeedback | null>(null);
  const recogRef = useRef<RecognitionLike | null>(null);
  const recogFinalRef = useRef("");
  const recorder = useRecorder();
  const recognitionSupported = typeof window !== "undefined" && !!getRecognitionCtor();

  const history = useQuery({ queryKey: ["speaking-list"], queryFn: () => api.listSpeaking({}) });
  const genPrompt = useMutation({
    mutationFn: () => api.generateSpeakingPrompt({ materialId: bindMaterial, category, template, topic: topic.trim() }),
    onSuccess: (r) => {
      setPrompt(r.prompt); setCuePoints(r.cuePoints); setPrepSec(r.prepSec); setSpeakSec(r.speakSec); setTips(r.tips);
      setPhase("ready"); setFeedback(null); setTranscript(""); recorder.reset(); setError("");
    },
    onError: (e) => setError(errMsg(e)),
  });
  const evaluate = useMutation({
    mutationFn: async () => {
      let audio: { dataBase64: string; mimeType: string; name: string } | null = null;
      if (saveAudio && recorder.blob) {
        const ext = recorder.blob.type.includes("mp4") ? "m4a" : recorder.blob.type.includes("ogg") ? "ogg" : "webm";
        const file = new File([recorder.blob], `speaking.${ext}`, { type: recorder.blob.type });
        const { dataBase64, mimeType } = await fileToBase64(file);
        audio = { dataBase64, mimeType: mimeType || recorder.blob.type, name: file.name };
      }
      return api.evaluateSpeaking({
        materialId: bindMaterial, category, template, prompt: prompt.trim(),
        cuePoints: cuePoints.join("；"), transcript: transcript.trim(), transcriptSource,
        durationSec: recorder.seconds, saveAudio, audio,
      });
    },
    onSuccess: (r) => { qc.invalidateQueries(); setFeedback(r); setError(""); window.scrollTo({ top: 0 }); },
    onError: (e) => setError(errMsg(e)),
  });
  const delAttempt = useMutation({
    mutationFn: (id: number) => api.deleteSpeaking({ id }),
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => setError(errMsg(e)),
  });

  useEffect(() => {
    if (phase !== "prep" && phase !== "recording") return;
    if (countdown <= 0) {
      if (phase === "prep") { setPhase("ready"); }
      else if (phase === "recording") { stopRecording(); }
      return;
    }
    const t = window.setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, countdown]);

  const startPrep = () => { setCountdown(prepSec); setPhase("prep"); };
  const startRecording = async () => {
    setError(""); setFeedback(null);
    recogFinalRef.current = "";
    setTranscript("");
    const started = await recorder.start();
    if (!started) { setPhase("ready"); return; }
    setPhase("recording");
    setCountdown(speakSec);
    const Ctor = getRecognitionCtor();
    if (Ctor) {
      try {
        const rec = new Ctor();
        rec.lang = category === "gaokao" || category === "custom" ? "en-US" : "en-US";
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (e) => {
          let interim = "";
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i]!;
            if (r.isFinal) recogFinalRef.current += `${r[0].transcript} `;
            else interim += r[0].transcript;
          }
          setTranscript((recogFinalRef.current + interim).trim());
          setTranscriptSource("recognition");
        };
        rec.onerror = (e) => {
          if (e.error !== "no-speech" && e.error !== "aborted") {
            setRecogNote("语音识别中断，录音仍在继续；录完可手动补全转写再评分。");
          }
        };
        rec.onend = () => { /* keep final transcript */ };
        recogRef.current = rec;
        rec.start();
        setRecogNote("正在用浏览器语音识别实时转写（Chrome 效果最好）。");
      } catch {
        setRecogNote("语音识别启动失败，录音不受影响；录完请手动输入转写。");
      }
    } else {
      setRecogNote("当前浏览器不支持语音识别（SpeechRecognition）。录音可回放，评分前请手动输入你说的内容。");
    }
  };
  const stopRecording = () => {
    recorder.stop();
    try { recogRef.current?.stop(); } catch { /* already stopped */ }
    recogRef.current = null;
    setPhase("done");
  };

  return (
    <div className="mt-5 space-y-5">
      <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="口语题目设置">
        <h2 className="font-serif-cn flex items-center gap-2 text-lg font-bold"><Mic className="h-5 w-5 text-[var(--teal)]" aria-hidden />选择口语模板</h2>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="口语考试类别">
          {SPEAKING_TEMPLATES.map((t) => (
            <button key={t.category} type="button" aria-pressed={category === t.category}
              onClick={() => { setCategory(t.category); setTemplate(t.templates[0]!); }}
              className={`rounded-full px-3 py-1.5 text-[13px] ${category === t.category ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
              {categoryLabel(t.category)}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="口语模板">
          {templates.map((t) => (
            <button key={t} type="button" aria-pressed={template === t} onClick={() => setTemplate(t)}
              className={`rounded-full px-3 py-1.5 text-[13px] ${template === t ? "bg-[var(--teal-bg)] font-semibold text-[var(--teal)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>{t}</button>
          ))}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="sp-material" className="text-sm font-medium">绑定已有资料（可选）</label>
            <select id="sp-material" value={bindMaterial ?? ""} onChange={(e) => setBindMaterial(e.target.value ? Number(e.target.value) : null)}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
              <option value="">不绑定，按模板出题</option>
              {materials.map((m) => <option key={m.id} value={m.id}>{categoryLabel(m.category)} · {m.title}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="sp-topic" className="text-sm font-medium">主题（可选）</label>
            <input id="sp-topic" {...FIELDS.generateSpeakingPrompt.topic} value={topic} onChange={(e) => setTopic(e.target.value)}
              placeholder="例如：technology / hometown / 校园生活" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
          </div>
        </div>
        {error && <div className="mt-3"><ErrorNote text={error} /></div>}
        <button type="button" disabled={genPrompt.isPending} onClick={() => { setError(""); genPrompt.mutate(); }}
          className="mt-4 w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
          {genPrompt.isPending ? <Spinner label="AI 出题中…" /> : prompt ? "换一道题" : "生成口语题目"}
        </button>
        <div className="mt-3">
          <label htmlFor="sp-custom" className="text-sm font-medium">或自己输入题目（自定义）</label>
          <textarea id="sp-custom" {...FIELDS.evaluateSpeaking.prompt} value={prompt} onChange={(e) => { setPrompt(e.target.value); if (phase === "setup") setPhase("ready"); }}
            rows={2} placeholder="粘贴或输入你的口语题目…" className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
        </div>
      </section>

      {prompt.trim() && (
        <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="口语作答">
          <p className="text-xs font-semibold text-[var(--teal)]">{template} · 准备 {prepSec} 秒 · 答题 {speakSec} 秒</p>
          <p className="font-serif-cn mt-2 text-xl font-bold leading-relaxed">{prompt}</p>
          {cuePoints.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--dim)]">
              {cuePoints.map((c, i) => <li key={i}>{c}</li>)}
            </ul>
          )}
          {tips && <p className="mt-2 text-sm text-[var(--dim)]">策略：{tips}</p>}

          {!recorder.supported && (
            <div className="mt-3"><ErrorNote text="当前浏览器不支持录音（需要麦克风与 MediaRecorder）。请换 Chrome / Edge / Safari 最新版；也可以在下方手动输入回答文字，AI 仍可按转写评分（不含发音评价）。" /></div>
          )}
          {recorder.error && <div className="mt-3"><ErrorNote text={recorder.error} /></div>}
          {!recognitionSupported && (
            <p className="mt-3 rounded-lg bg-[var(--amber-bg)] px-3 py-2 text-sm text-[var(--amber)]">
              当前浏览器不支持语音识别转写：录音可正常回放，评分前请手动输入你说的内容，AI 不会假装已转写。
            </p>
          )}

          <div className="mt-5 text-center">
            {phase === "prep" && (
              <>
                <p className="text-sm text-[var(--dim)]">准备时间（构思结构与要点）</p>
                <p className="font-serif-cn text-5xl font-bold" role="timer" aria-label={`准备还剩 ${countdown} 秒`}>{countdown}</p>
                <button type="button" onClick={() => setPhase("ready")} className="mt-3 rounded-full bg-[var(--surface2)] px-5 py-2.5 font-semibold">跳过准备，直接录音</button>
              </>
            )}
            {(phase === "ready" || phase === "setup") && (
              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" onClick={startPrep} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface2)] px-5 py-3 font-semibold">
                  <AlarmClock className="h-4 w-4" aria-hidden />开始准备倒计时（{prepSec} 秒）
                </button>
                <button type="button" onClick={() => void startRecording()} disabled={!recorder.supported}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--coral)] px-6 py-3 font-semibold text-white disabled:opacity-50">
                  <Mic className="h-5 w-5" aria-hidden />开始录音
                </button>
              </div>
            )}
            {phase === "recording" && (
              <>
                <p className="inline-flex items-center gap-2 font-semibold text-[var(--coral)]">
                  <span className="h-3 w-3 animate-pulse rounded-full bg-[var(--coral)]" aria-hidden />
                  录音中 {fmtClock(recorder.seconds)} · 答题还剩 {fmtClock(Math.max(0, countdown))}
                </p>
                <div className="mx-auto mt-2 h-2 max-w-sm overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar"
                  aria-valuenow={Math.round((recorder.seconds / Math.max(1, speakSec)) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="答题进度">
                  <div className="h-full bg-[var(--coral)] transition-all" style={{ width: `${Math.min(100, (recorder.seconds / Math.max(1, speakSec)) * 100)}%` }} />
                </div>
                <button type="button" onClick={stopRecording}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-6 py-3 font-semibold text-[var(--on-accent)]">
                  <Square className="h-4 w-4" aria-hidden />停止录音
                </button>
              </>
            )}
            {phase === "done" && recorder.url && (
              <div className="text-left">
                <p className="text-sm font-medium">录音完成 · {fmtClock(recorder.seconds)}，先回放检查清晰度：</p>
                <audio src={recorder.url} controls className="mt-2 w-full" aria-label="回放我的口语录音" />
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => { recorder.reset(); setTranscript(""); setPhase("ready"); }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-semibold">
                    <RotateCcw className="h-4 w-4" aria-hidden />删除并重录
                  </button>
                  <label className="inline-flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={saveAudio} onChange={(e) => setSaveAudio(e.target.checked)} className="h-4 w-4" />
                    保存录音到历史（用于回放对比，可随时删除）
                  </label>
                </div>
              </div>
            )}
          </div>

          {(phase === "recording" || phase === "done" || !recorder.supported) && (
            <div className="mt-5">
              <label htmlFor="sp-transcript" className="text-sm font-medium">
                转写文字{transcriptSource === "recognition" ? "（语音识别，可修正）" : "（手动输入）"}
              </label>
              <textarea id="sp-transcript" {...FIELDS.evaluateSpeaking.transcript} value={transcript}
                onChange={(e) => { setTranscript(e.target.value); setTranscriptSource("manual"); }}
                rows={5} placeholder={recognitionSupported ? "录音时这里会实时出现识别文字…" : "把你刚才说的内容打出来，AI 按此评分…"}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
              {recogNote && <p className="mt-1 text-xs text-[var(--dim)]">{recogNote}</p>}
              <button type="button" disabled={evaluate.isPending || phase === "recording"}
                onClick={() => {
                  if (transcript.trim().length < 10) { setError("转写文字太短，无法评分。请确认录音清晰并补全转写，或重新录制。"); return; }
                  setError(""); evaluate.mutate();
                }}
                className="mt-3 w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
                {evaluate.isPending ? <Spinner label="AI 评分中…" /> : "提交 AI 评分与反馈"}
              </button>
            </div>
          )}
        </section>
      )}

      {feedback && <SpeakingFeedbackView data={feedback} />}

      <section aria-label="口语练习历史">
        <h2 className="font-serif-cn text-lg font-bold">口语历史与进步对比</h2>
        {history.isPending ? <p className="mt-3 text-[var(--dim)]"><Spinner label="加载中…" /></p>
          : !history.data?.items.length ? <p className="mt-2 text-sm text-[var(--dim)]">还没有口语记录。完成第一次录音评分后，这里会保存题目、转写、分数与录音，方便对比进步。</p>
          : (
            <div className="mt-3 space-y-3">
              {history.data.items.length > 1 && (
                <p className="rounded-[var(--radius)] bg-[var(--surface)] p-4 text-sm leading-relaxed">
                  最近 {Math.min(5, history.data.items.length)} 次：{history.data.items.slice(0, 5).map((it) => `${fmtDate(it.createdAt)} ${it.scoreLabel}${it.wpm ? `（${it.wpm} WPM）` : ""}`).join(" → ")}
                </p>
              )}
              {history.data.items.map((it) => (
                <SpeakingHistoryCard key={it.id} item={it} onDelete={() => delAttempt.mutate(it.id)} deleting={delAttempt.isPending} />
              ))}
            </div>
          )}
      </section>
    </div>
  );
}

function SpeakingFeedbackView({ data }: { data: SpeakingFeedback }) {
  const f = data.feedback;
  const rows: [string, string][] = [
    ["任务完成度", f.taskCompletion], ["流利度", f.fluency], ["语法", f.grammar],
    ["词汇", f.vocabulary], ["结构与连贯性", f.coherence], ["发音可懂度（估计）", f.pronunciationNote],
  ];
  return (
    <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="AI 口语反馈">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-serif-cn text-xl font-bold">{data.scoreLabel}</h2>
        <p className="text-sm text-[var(--dim)]">语速 {data.wpm || "—"} WPM · 填充词 {data.fillerCount} 个</p>
      </div>
      <dl className="mt-4 space-y-3">
        {rows.map(([label, text]) => text && (
          <div key={label}><dt className="font-semibold">{label}</dt><dd className="mt-0.5 leading-relaxed text-[var(--dim)]">{text}</dd></div>
        ))}
      </dl>
      {f.corrections.length > 0 && (
        <>
          <h3 className="font-serif-cn mt-5 text-lg font-bold">逐句纠正</h3>
          <ul className="mt-2 space-y-2.5">
            {f.corrections.map((c, i) => (
              <li key={i} className="rounded-lg bg-[var(--surface2)] p-3 text-sm leading-relaxed">
                <p className="text-[var(--coral)] line-through decoration-1">{c.original}</p>
                <p className="mt-0.5 font-medium text-[var(--teal)]">{c.corrected}</p>
                <p className="mt-0.5 text-[var(--dim)]">{c.note}</p>
              </li>
            ))}
          </ul>
        </>
      )}
      {f.upgrades.length > 0 && (
        <>
          <h3 className="font-serif-cn mt-5 text-lg font-bold">升级表达</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed">
            {f.upgrades.map((u, i) => <li key={i}>{u}</li>)}
          </ul>
        </>
      )}
      {f.modelAnswer && (
        <>
          <h3 className="font-serif-cn mt-5 text-lg font-bold">示范回答</h3>
          <p className="mt-2 whitespace-pre-wrap leading-relaxed">{f.modelAnswer}</p>
        </>
      )}
      {f.nextDrill && <p className="mt-4 rounded-lg bg-[var(--amber-bg)] px-3 py-2 text-sm leading-relaxed"><span className="font-semibold text-[var(--amber)]">下一次专项练习 · </span>{f.nextDrill}</p>}
    </section>
  );
}

function SpeakingHistoryCard({ item, onDelete, deleting }: { item: SpeakingItem; onDelete: () => void; deleting: boolean }) {
  const [open, setOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  return (
    <article className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{item.scoreLabel} <span className="text-sm font-normal text-[var(--dim)]">· {categoryLabel(item.category)} · {item.template}</span></p>
          <p className="mt-0.5 truncate text-sm text-[var(--dim)]">{item.prompt}</p>
          <p className="mt-0.5 text-xs text-[var(--dim)]">
            {fmtDate(item.createdAt)} · 时长 {fmtClock(item.durationSec)} · {item.wpm || "—"} WPM · 填充词 {item.fillerCount}
            · 转写来源：{item.transcriptSource === "recognition" ? "语音识别" : "手动输入"}
          </p>
        </div>
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
          className="shrink-0 rounded-full bg-[var(--surface2)] px-3.5 py-1.5 text-sm font-semibold">{open ? "收起" : "详情"}</button>
      </div>
      {open && (
        <div className="mt-3 space-y-3 text-sm leading-relaxed">
          {item.audioUrl && <audio src={item.audioUrl} controls className="w-full" aria-label="回放保存的口语录音" />}
          <div><p className="font-semibold">转写</p><p className="mt-0.5 whitespace-pre-wrap text-[var(--dim)]">{item.transcript}</p></div>
          <SpeakingFeedbackView data={{ id: item.id, wpm: item.wpm, fillerCount: item.fillerCount, scoreLabel: item.scoreLabel, feedback: item.feedback }} />
          {confirmDel ? (
            <div className="flex flex-wrap items-center gap-2" role="alertdialog" aria-label="确认删除口语记录">
              <span className="text-[var(--coral)]">删除这次记录与录音？</span>
              <button type="button" disabled={deleting} onClick={onDelete} className="rounded-full bg-[var(--coral)] px-4 py-1.5 font-semibold text-white disabled:opacity-60">确认删除</button>
              <button type="button" onClick={() => setConfirmDel(false)} className="rounded-full bg-[var(--surface2)] px-4 py-1.5 font-medium">取消</button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDel(true)} className="inline-flex items-center gap-1.5 text-[var(--coral)]">
              <Trash2 className="h-4 w-4" aria-hidden />删除记录与录音
            </button>
          )}
        </div>
      )}
    </article>
  );
}

/* ---------------- Writing Studio ---------------- */

type WritingList = ApiResponse<typeof api, "listWriting">;
type WritingAttempt = WritingList["attempts"][number];
type WritingDraft = WritingList["drafts"][number];

type WritingTpl = { key: string; category: CategoryKey; label: string; minutes: number; minWords: number; wordsLabel: string; taskNote: string; dimensions: string[] };
const WRITING_TPLS: WritingTpl[] = [
  { key: "ielts_task1_academic", category: "ielts", label: "Task 1 学术类（图表）", minutes: 20, minWords: 150, wordsLabel: "至少 150 词", taskNote: "描述图表主要特征，必须有 overview，选取关键数据并比较，不写个人观点。", dimensions: ["Task Achievement", "Coherence & Cohesion", "Lexical Resource", "Grammatical Range & Accuracy"] },
  { key: "ielts_task1_general", category: "ielts", label: "Task 1 培训类（书信）", minutes: 20, minWords: 150, wordsLabel: "至少 150 词", taskNote: "写书信覆盖全部要点，语气与收信人身份匹配。", dimensions: ["Task Achievement", "Coherence & Cohesion", "Lexical Resource", "Grammatical Range & Accuracy"] },
  { key: "ielts_task2", category: "ielts", label: "Task 2 议论文", minutes: 40, minWords: 250, wordsLabel: "至少 250 词", taskNote: "立场全程清晰，每段一个中心论点并充分展开。", dimensions: ["Task Response", "Coherence & Cohesion", "Lexical Resource", "Grammatical Range & Accuracy"] },
  { key: "toefl_integrated", category: "toefl", label: "Integrated 综合写作", minutes: 20, minWords: 150, wordsLabel: "150-225 词", taskNote: "概括讲座如何回应阅读观点，不加入个人意见。", dimensions: ["内容完整度", "组织结构", "语言运用"] },
  { key: "toefl_academic_discussion", category: "toefl", label: "Academic Discussion", minutes: 10, minWords: 100, wordsLabel: "至少 100 词", taskNote: "回应教授问题发表看法并展开理由。", dimensions: ["任务完成", "展开深度", "语言运用"] },
  { key: "cet4_writing", category: "cet4", label: "四级写作", minutes: 30, minWords: 120, wordsLabel: "120-180 词", taskNote: "按题目/提纲写短文，结构完整，观点明确。15 分五档。", dimensions: ["内容", "结构", "语言"] },
  { key: "cet4_translation", category: "cet4", label: "四级汉译英翻译", minutes: 30, minWords: 80, wordsLabel: "译文约 100-140 词", taskNote: "题目区放中文原文，作文区写英文译文。15 分五档。", dimensions: ["准确性", "流畅度", "语言规范"] },
  { key: "cet6_writing", category: "cet6", label: "六级写作", minutes: 30, minWords: 150, wordsLabel: "150-200 词", taskNote: "议论文论证有深度，词汇句式达到六级水平。15 分五档。", dimensions: ["内容与论证", "结构", "语言"] },
  { key: "cet6_translation", category: "cet6", label: "六级汉译英翻译", minutes: 30, minWords: 110, wordsLabel: "译文约 130-180 词", taskNote: "题目区放中文原文，作文区写英文译文。15 分五档。", dimensions: ["准确性", "流畅度", "语言规范"] },
  { key: "gaokao_applied", category: "gaokao", label: "高考英语应用文", minutes: 20, minWords: 70, wordsLabel: "约 80 词", taskNote: "格式正确、要点齐全、语气得体。15 分五档。", dimensions: ["要点与格式", "内容与逻辑", "语言准确得体"] },
  { key: "gaokao_continuation", category: "gaokao", label: "高考英语读后续写", minutes: 40, minWords: 130, wordsLabel: "约 150 词（两段）", taskNote: "按原文与段首句续写两段，情节与情感衔接。25 分五档。", dimensions: ["情节衔接", "内容丰富度", "语言质量", "结构连贯"] },
  { key: "zhongkao_english", category: "zhongkao", label: "中考英语作文", minutes: 25, minWords: 70, wordsLabel: "80-100 词", taskNote: "要点齐全，时态正确，适当用连接词。", dimensions: ["要点完整", "语言准确", "结构衔接"] },
  { key: "kaoyan1_small", category: "kaoyan", label: "考研英语一小作文", minutes: 15, minWords: 90, wordsLabel: "约 100 词", taskNote: "应用文格式规范，语域正式。10 分五档。", dimensions: ["格式与要点", "内容组织", "语言与语域"] },
  { key: "kaoyan1_big", category: "kaoyan", label: "考研英语一大作文（图画）", minutes: 35, minWords: 160, wordsLabel: "160-200 词", taskNote: "描述图画、阐释寓意、发表评论。20 分五档。", dimensions: ["描述与寓意", "论证结构", "语言质量"] },
  { key: "kaoyan2_small", category: "kaoyan", label: "考研英语二小作文", minutes: 15, minWords: 90, wordsLabel: "约 100 词", taskNote: "应用文格式规范，要点齐全。10 分五档。", dimensions: ["格式与要点", "内容组织", "语言准确"] },
  { key: "kaoyan2_big", category: "kaoyan", label: "考研英语二大作文（图表）", minutes: 30, minWords: 140, wordsLabel: "约 150 词", taskNote: "描述数据、分析原因、给出评论。15 分五档。", dimensions: ["数据描述", "分析评论", "语言质量"] },
  { key: "tem4_writing", category: "tem4", label: "专四写作", minutes: 45, minWords: 180, wordsLabel: "约 200 词", taskNote: "观点明确，论证充分。20 分。", dimensions: ["内容论证", "结构衔接", "语言质量"] },
  { key: "tem8_writing", category: "tem8", label: "专八写作", minutes: 45, minWords: 280, wordsLabel: "约 300 词", taskNote: "批判性思维，论证严密，语言地道。20 分。", dimensions: ["思想与论证", "结构", "语言地道性"] },
  { key: "ap_lang_synthesis", category: "ap", label: "AP Lang Synthesis", minutes: 40, minWords: 300, wordsLabel: "建议 350-550 词", taskNote: "综合至少 3 个来源形成论点并引用。0-6 分 rubric。", dimensions: ["Thesis (0-1)", "Evidence & Commentary (0-4)", "Sophistication (0-1)"] },
  { key: "ap_lang_rhetorical", category: "ap", label: "AP Lang Rhetorical Analysis", minutes: 40, minWords: 300, wordsLabel: "建议 350-550 词", taskNote: "分析修辞选择如何实现目的，紧扣文本证据。0-6 分。", dimensions: ["Thesis (0-1)", "Evidence & Commentary (0-4)", "Sophistication (0-1)"] },
  { key: "ap_lang_argument", category: "ap", label: "AP Lang Argument", minutes: 40, minWords: 300, wordsLabel: "建议 350-550 词", taskNote: "表明立场并用证据论证，处理反方。0-6 分。", dimensions: ["Thesis (0-1)", "Evidence & Commentary (0-4)", "Sophistication (0-1)"] },
  { key: "ap_lit_essay", category: "ap", label: "AP Literature 文学分析", minutes: 40, minWords: 300, wordsLabel: "建议 350-550 词", taskNote: "分析作者选择如何塑造意义。0-6 分。", dimensions: ["Thesis (0-1)", "Evidence & Commentary (0-4)", "Sophistication (0-1)"] },
  { key: "ap_history_dbq", category: "ap", label: "AP History DBQ", minutes: 60, minWords: 400, wordsLabel: "建议 450-700 词", taskNote: "用史料+外部知识论证，含 contextualization 与 sourcing。0-7 分。", dimensions: ["Thesis (0-1)", "Contextualization (0-1)", "Evidence (0-3)", "Analysis & Reasoning (0-2)"] },
  { key: "ap_history_leq", category: "ap", label: "AP History LEQ", minutes: 40, minWords: 350, wordsLabel: "建议 400-600 词", taskNote: "用史实论证，体现历史思维。0-6 分。", dimensions: ["Thesis (0-1)", "Contextualization (0-1)", "Evidence (0-2)", "Analysis & Reasoning (0-2)"] },
  { key: "ap_history_saq", category: "ap", label: "AP History SAQ", minutes: 15, minWords: 90, wordsLabel: "每问 2-4 句", taskNote: "逐问简答，史实具体。0-3 分。", dimensions: ["Part A (0-1)", "Part B (0-1)", "Part C (0-1)"] },
  { key: "ib_essay", category: "ib", label: "IB 论文", minutes: 60, minWords: 400, wordsLabel: "按科目要求", taskNote: "探究与批判性思维，证据分析平衡。", dimensions: ["知识与理解", "分析与评价", "结构与表达"] },
  { key: "alevel_essay", category: "alevel", label: "A-Level / GCSE 论文", minutes: 45, minWords: 350, wordsLabel: "按 Paper 要求", taskNote: "紧扣 command word，按 mark scheme 得分点组织。", dimensions: ["AO1 知识理解", "AO2 应用分析", "AO3 评价"] },
  { key: "gre_awa", category: "gre_gmat", label: "GRE Analytical Writing", minutes: 30, minWords: 350, wordsLabel: "建议 400-600 词", taskNote: "Issue 议论文，考虑复杂性与反方。0-6 分。", dimensions: ["论点与论证", "组织衔接", "语言控制"] },
  { key: "school_essay", category: "school", label: "学校作文（语文/英语）", minutes: 45, minWords: 300, wordsLabel: "按老师要求", taskNote: "审题立意、结构完整、内容充实、语言流畅。", dimensions: ["审题立意", "内容", "结构", "语言表达"] },
  { key: "custom", category: "custom", label: "自定义写作 / rubric", minutes: 40, minWords: 150, wordsLabel: "自定义", taskNote: "粘贴自己的题目与评分标准（可选），按 rubric 逐项批改。", dimensions: ["内容", "结构", "语言"] },
];
const writingTplOf = (key: string) => WRITING_TPLS.find((t) => t.key === key) ?? WRITING_TPLS[WRITING_TPLS.length - 1]!;
const countWordsClient = (text: string) =>
  (text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g)?.length ?? 0) + (text.match(/[一-鿿]/g)?.length ?? 0);

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function WritingView({ materialId, materials, go }: {
  materialId?: number; materials: Dashboard["materials"]; go: (v: View) => void;
}) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["writing"], queryFn: () => api.listWriting({}) });
  const boundInit = materials.find((m) => m.id === materialId);
  const [tab, setTab] = useState<"compose" | "history" | "result">("compose");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draftId, setDraftId] = useState<number | null>(null);
  const [boundId, setBoundId] = useState<number | null>(materialId ?? null);
  const [category, setCategory] = useState<CategoryKey>((boundInit?.category as CategoryKey) ?? "ielts");
  const [templateKey, setTemplateKey] = useState(() => {
    const cat = boundInit?.category ?? "ielts";
    return (WRITING_TPLS.find((t) => t.category === cat) ?? writingTplOf("ielts_task2")).key;
  });
  const [topic, setTopic] = useState("");
  const [prompt, setPrompt] = useState("");
  const [essay, setEssay] = useState("");
  const [outline, setOutline] = useState("");
  const [mode, setMode] = useState<"exam" | "practice">("practice");
  const [targetScore, setTargetScore] = useState(boundInit?.targetScore ?? "");
  const [customRubric, setCustomRubric] = useState("");
  const [parentAttemptId, setParentAttemptId] = useState<number | null>(null);
  const [hints, setHints] = useState<{ outlineHints: string[]; evidenceHints: string[]; tips: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState("");
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastSavedRef = useRef("");
  const tpl = writingTplOf(templateKey);
  const templatesForCat = WRITING_TPLS.filter((t) => t.category === category);
  const wordCount = countWordsClient(essay);
  const paragraphCount = essay.split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean).length;
  const remaining = tpl.minutes * 60 - elapsed;

  useEffect(() => {
    if (!running) return;
    const iv = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, [running]);
  useEffect(() => {
    if (mode === "exam" && remaining <= 0 && elapsed > 0 && !timeUp) {
      setTimeUp(true);
      setNotice("限时已到。作文没有丢失——可以现在提交批改，也可以继续写完再交（会记录实际用时）。");
    }
  }, [mode, remaining, elapsed, timeUp]);

  const snapshot = JSON.stringify({ boundId, category, templateKey, prompt, essay, outline, mode, targetScore, parentAttemptId });
  useEffect(() => {
    if (tab !== "compose") return;
    if (!prompt.trim() && !essay.trim()) return;
    if (snapshot === lastSavedRef.current) return;
    const t = setTimeout(async () => {
      try {
        const r = await api.saveWritingDraft({
          id: draftId, materialId: boundId, category, template: templateKey, prompt, essay, outline,
          mode, targetScore, parentAttemptId,
        });
        lastSavedRef.current = snapshot;
        setDraftId(r.id);
        setSavedAt(new Date(r.updatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
        qc.invalidateQueries({ queryKey: ["writing"] });
      } catch { /* autosave failure is non-blocking; submit still works */ }
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, tab]);

  const resetTimer = () => { setElapsed(0); setRunning(false); setTimeUp(false); };
  const pickCategory = (c: CategoryKey) => {
    setCategory(c);
    const first = WRITING_TPLS.find((t) => t.category === c);
    setTemplateKey(first ? first.key : "custom");
    setConfirmSubmit(false);
  };
  const loadDraft = (d: WritingDraft) => {
    setDraftId(d.id); setBoundId(d.materialId); setCategory(d.category as CategoryKey);
    setTemplateKey(d.template); setPrompt(d.prompt); setEssay(d.essay); setOutline(d.outline);
    setMode(d.mode === "exam" ? "exam" : "practice"); setTargetScore(d.targetScore);
    setParentAttemptId(d.parentAttemptId); setHints(null); setConfirmSubmit(false); resetTimer();
    lastSavedRef.current = JSON.stringify({
      boundId: d.materialId, category: d.category, templateKey: d.template, prompt: d.prompt,
      essay: d.essay, outline: d.outline, mode: d.mode, targetScore: d.targetScore, parentAttemptId: d.parentAttemptId,
    });
    setTab("compose"); setNotice("草稿已载入，修改会自动保存。"); setError("");
    window.scrollTo({ top: 0 });
  };
  const startSecondDraft = (a: WritingAttempt) => {
    setDraftId(null); setBoundId(a.materialId); setCategory(a.category as CategoryKey);
    setTemplateKey(a.template); setPrompt(a.prompt); setEssay(a.essay); setOutline(a.outline);
    setMode(a.mode === "exam" ? "exam" : "practice"); setTargetScore(a.targetScore);
    setParentAttemptId(a.id); setHints(null); setConfirmSubmit(false); resetTimer();
    lastSavedRef.current = "";
    setTab("compose");
    setNotice(`正在写第二稿（上一稿预估 ${a.scoreLabel}，批注 ${a.errorCount} 处）。按批注修改后提交，会自动对比两稿。`);
    setError("");
    window.scrollTo({ top: 0 });
  };
  const newDraft = () => {
    setDraftId(null); setPrompt(""); setEssay(""); setOutline(""); setParentAttemptId(null);
    setHints(null); setConfirmSubmit(false); resetTimer(); lastSavedRef.current = "";
    setTab("compose"); setNotice("已开始新草稿。"); setError("");
  };

  const genPrompt = useMutation({
    mutationFn: () => api.generateWritingPrompt({ materialId: boundId, category, template: templateKey, topic: topic.trim() }),
    onSuccess: (r) => {
      setPrompt(r.sourceMaterial ? `${r.prompt}\n\n【配套材料】\n${r.sourceMaterial}` : r.prompt);
      setHints({ outlineHints: r.outlineHints, evidenceHints: r.evidenceHints, tips: r.tips });
      setConfirmSubmit(false);
      setNotice("题目已生成。先看提纲提示，写提纲再动笔；限时模式可点开始计时。");
      setError("");
    },
    onError: (e) => setError(errMsg(e)),
  });
  const extract = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > 25 * 1024 * 1024) throw new Error("文件太大了（上限 25MB），请压缩或拆分后再传。");
      const isText = file.type.startsWith("text/") || /\.(txt|md)$/i.test(file.name);
      if (isText) return { text: (await file.text()).trim(), kind: "text" };
      const mime = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : file.type;
      return api.extractWritingText({ file: { dataBase64: await encodeFile(file), mimeType: mime, name: file.name } });
    },
    onSuccess: (r) => {
      if (!r.text) { setError("没有识别到文字，请换个文件或直接粘贴作文。"); return; }
      setEssay(r.text);
      setConfirmSubmit(false);
      setNotice(r.kind === "photo"
        ? "照片已识别成文字并填入作文区。请逐句核对识别结果（尤其是手写字迹），改好后再提交批改——批改会按识别文本评分。"
        : "文件文字已填入作文区，请核对分段与内容后再提交批改。");
      setError("");
    },
    onError: (e) => setError(errMsg(e)),
  });
  const grade = useMutation({
    mutationFn: () => api.gradeWriting({
      draftId, parentAttemptId, materialId: boundId, category, template: templateKey,
      prompt: prompt.trim(), essay: essay.trim(), outline, mode,
      durationSec: elapsed, targetScore: targetScore.trim(),
      customRubric: templateKey === "custom" ? customRubric.trim() : "",
    }),
    onSuccess: (r) => {
      lastSavedRef.current = snapshot;
      setDraftId(null);
      setParentAttemptId(r.id);
      setSelectedId(r.id);
      setConfirmSubmit(false);
      setRunning(false);
      qc.invalidateQueries();
      setTab("result");
      window.scrollTo({ top: 0 });
    },
    onError: (e) => setError(`批改失败：${errMsg(e)} 作文与草稿都保留着，可以直接重试。`),
  });
  const deleteDraft = useMutation({
    mutationFn: (id: number) => api.deleteWritingDraft({ id }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["writing"] }),
    onError: (e) => setError(errMsg(e)),
  });

  const blockers: string[] = [];
  if (!prompt.trim()) blockers.push("还没有题目：AI 出题、粘贴自己的题目，或绑定资料生成。");
  if (!essay.trim()) blockers.push("作文是空的，先写下你的作文再提交。");
  else if (essay.trim().length < 40) blockers.push("作文太短（不足约 40 字），写满几句话再批改才有意义。");
  const warnings: string[] = [];
  if (essay.trim() && wordCount < tpl.minWords) warnings.push(`字数不足：当前约 ${wordCount} 词/字，要求 ${tpl.wordsLabel}。字数不足会在评分中扣分。`);
  if (essay.trim() && paragraphCount <= 1 && wordCount > 80) warnings.push("全文只有一段。分段（引言/主体/结论）对结构分很重要，建议先分段。");
  if (mode === "exam" && timeUp) warnings.push("已超过限时，提交时会记录实际用时。");
  if (!outline.trim()) warnings.push("还没有提纲。写提纲有助于结构分（不强制）。");

  const submit = () => {
    setError("");
    if (blockers.length) { setError(blockers.join(" ")); return; }
    if (warnings.length && !confirmSubmit) { setConfirmSubmit(true); return; }
    grade.mutate();
  };

  const attempts = list.data?.attempts ?? [];
  const drafts = list.data?.drafts ?? [];
  const selected = attempts.find((a) => a.id === selectedId) ?? null;
  const selectedParent = selected?.parentId ? attempts.find((a) => a.id === selected.parentId) ?? null : null;

  return (
    <div className="pt-6">
      <h1 className="font-serif-cn text-3xl font-bold">写作批改</h1>
      <p className="mt-1 text-sm text-[var(--dim)]">Writing Studio：按 IELTS / TOEFL / 四六级 / 高考 / 考研 / AP 等真实评分标准逐句批注，分数为 AI 预估区间。</p>
      <div className="mt-4 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface2)] p-1" role="tablist" aria-label="写作台或历史记录">
        {([["compose", "写作台"], ["history", `历史记录${attempts.length ? `（${attempts.length}）` : ""}`]] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key || (key === "history" && tab === "result")}
            onClick={() => setTab(key)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 font-semibold ${(tab === key || (key === "history" && tab === "result")) ? "bg-[var(--surface)] shadow-sm" : "text-[var(--dim)]"}`}>
            {key === "compose" ? <PenLine className="h-4 w-4" aria-hidden /> : <History className="h-4 w-4" aria-hidden />}{label}
          </button>
        ))}
      </div>
      {notice && tab === "compose" && <p className="mt-3 rounded-lg bg-[var(--teal-bg)] px-3 py-2 text-sm text-[var(--teal)]" role="status">{notice}</p>}
      {error && tab === "compose" && <div className="mt-3"><ErrorNote text={error} /></div>}

      {tab === "result" && (
        selected
          ? <WritingFeedbackView attempt={selected} parent={selectedParent} go={go}
              onSecondDraft={() => startSecondDraft(selected)}
              onDeleted={() => { setSelectedId(null); setTab("history"); }} />
          : <p className="py-16 text-center text-[var(--dim)]"><Spinner label="加载批改结果…" /></p>
      )}

      {tab === "history" && (
        <WritingHistory attempts={attempts} loading={list.isPending}
          onView={(a) => { setSelectedId(a.id); setTab("result"); window.scrollTo({ top: 0 }); }}
          onSecondDraft={startSecondDraft} onNew={newDraft} />
      )}

      {tab === "compose" && (
        <div className="mt-5 space-y-5">
          {parentAttemptId !== null && (
            <p className="rounded-lg bg-[var(--amber-bg)] px-3 py-2 text-sm text-[var(--amber)]">
              第二稿模式：提交后将与上一稿对比分数、错误数与分项变化。
              <button type="button" onClick={() => setParentAttemptId(null)} className="ml-2 font-semibold underline">取消关联</button>
            </p>
          )}
          <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="选择考试与题型">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="w-category" className="text-sm font-medium">考试类别</label>
                <select id="w-category" value={category} onChange={(e) => pickCategory(e.target.value as CategoryKey)}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
                  {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="w-material" className="text-sm font-medium">绑定学习资料（可选，作为出题/论据来源）</label>
                <select id="w-material" value={boundId ?? ""} onChange={(e) => setBoundId(e.target.value ? Number(e.target.value) : null)}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
                  <option value="">不绑定</option>
                  {materials.map((m) => <option key={m.id} value={m.id}>{m.title}（{categoryLabel(m.category)}）</option>)}
                </select>
              </div>
            </div>
            <span className="mt-4 block text-sm font-medium" id="w-tpl-label">写作题型</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-labelledby="w-tpl-label">
              {(templatesForCat.length ? templatesForCat : [writingTplOf("custom")]).map((t) => (
                <button key={t.key} type="button" aria-pressed={templateKey === t.key}
                  onClick={() => { setTemplateKey(t.key); setConfirmSubmit(false); }}
                  className={`rounded-full px-3.5 py-1.5 text-sm ${templateKey === t.key ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                  {t.label}
                </button>
              ))}
              {templatesForCat.length > 0 && templateKey !== "custom" && (
                <button type="button" onClick={() => setTemplateKey("custom")}
                  className="rounded-full bg-[var(--surface2)] px-3.5 py-1.5 text-sm text-[var(--dim)]">自定义 rubric</button>
              )}
            </div>
            {templatesForCat.length === 0 && (
              <p className="mt-2 text-sm text-[var(--dim)]">{categoryLabel(category)} 没有专属写作模板，将按自定义 rubric 批改（可在下方填写评分标准）。</p>
            )}
            <p className="mt-3 rounded-lg bg-[var(--surface2)] px-3 py-2 text-sm">
              <strong>{tpl.label}</strong> · 建议 {tpl.minutes} 分钟 · {tpl.wordsLabel}<br />
              <span className="text-[var(--dim)]">{tpl.taskNote} 评分维度：{tpl.dimensions.join(" / ")}。</span>
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="w-target" className="text-sm font-medium">目标分数（可选）</label>
                <input id="w-target" {...FIELDS.gradeWriting.targetScore} value={targetScore}
                  onChange={(e) => setTargetScore(e.target.value)} placeholder="例如：Band 7.0 / 12 分 / 5 分"
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
              </div>
              <div>
                <span className="text-sm font-medium" id="w-mode-label">作答模式</span>
                <div className="mt-1 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface2)] p-1" role="group" aria-labelledby="w-mode-label">
                  {([["practice", "不限时练习"], ["exam", `限时考试 ${tpl.minutes} 分钟`]] as const).map(([key, label]) => (
                    <button key={key} type="button" aria-pressed={mode === key}
                      onClick={() => { setMode(key); resetTimer(); }}
                      className={`rounded-full py-2 text-sm font-semibold ${mode === key ? "bg-[var(--surface)] shadow-sm" : "text-[var(--dim)]"}`}>{label}</button>
                  ))}
                </div>
              </div>
            </div>
            {templateKey === "custom" && (
              <div className="mt-3">
                <label htmlFor="w-rubric" className="text-sm font-medium">自定义评分标准 rubric（可选）</label>
                <textarea id="w-rubric" rows={3} {...FIELDS.gradeWriting.customRubric} value={customRubric} onChange={(e) => setCustomRubric(e.target.value)}
                  placeholder="粘贴老师或考试的评分标准，例如：内容 40 分、结构 30 分、语言 30 分……"
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
              </div>
            )}
          </section>

          <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="开始方式">
            <h2 className="font-serif-cn text-lg font-bold">三种开始方式</h2>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <label htmlFor="w-topic" className="sr-only">AI 出题主题（可选）</label>
              <input id="w-topic" {...FIELDS.generateWritingPrompt.topic} value={topic} onChange={(e) => setTopic(e.target.value)}
                placeholder="主题（可选）：如 环境、科技与教育、校园生活"
                className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
              <button type="button" disabled={genPrompt.isPending} onClick={() => { setError(""); genPrompt.mutate(); }}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-60">
                {genPrompt.isPending ? <Spinner label="AI 出题中…" /> : <><Sparkles className="h-4 w-4" aria-hidden />AI 出题</>}
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => document.getElementById("w-prompt")?.focus()}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--surface2)] py-2.5 text-sm font-semibold">
                <Pencil className="h-4 w-4" aria-hidden />粘贴自己的题目与作文
              </button>
              <button type="button" disabled={extract.isPending} onClick={() => fileRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--surface2)] py-2.5 text-sm font-semibold disabled:opacity-60">
                {extract.isPending ? <Spinner label="识别中…" /> : <><Upload className="h-4 w-4" aria-hidden />上传作文照片/PDF/文本</>}
              </button>
              <input ref={fileRef} type="file" accept=".pdf,.txt,.md,image/jpeg,image/png" className="hidden"
                aria-label="上传作文文件" onChange={(e) => { const f = e.target.files?.[0]; if (f) extract.mutate(f); e.target.value = ""; }} />
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">上传照片/PDF 会先识别成可编辑文字填入作文区，你核对修改后再批改；识别失败会明确提示，不会假装读懂。</p>
            {hints && (
              <div className="mt-3 space-y-2 rounded-lg bg-[var(--teal-bg)] px-3 py-2.5 text-sm">
                <p><strong>审题策略：</strong>{hints.tips}</p>
                {hints.outlineHints.length > 0 && <p><strong>提纲提示：</strong>{hints.outlineHints.join("；")}</p>}
                {hints.evidenceHints.length > 0 && <p><strong>可用论据：</strong>{hints.evidenceHints.join("；")}</p>}
              </div>
            )}
          </section>

          <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="写作编辑器">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif-cn text-lg font-bold">编辑器</h2>
              <span className="text-xs text-[var(--dim)]" role="status">
                {savedAt ? `草稿已自动保存 ${savedAt}` : "输入后自动保存草稿"}
              </span>
            </div>
            <label htmlFor="w-prompt" className="mt-3 block text-sm font-medium">题目（含配套材料）</label>
            <textarea id="w-prompt" rows={5} {...FIELDS.gradeWriting.prompt} value={prompt}
              onChange={(e) => { setPrompt(e.target.value); setConfirmSubmit(false); }}
              placeholder="题目会出现在这里，也可以直接粘贴你自己的题目（翻译题把中文原文粘贴到这里）。"
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
            <label htmlFor="w-outline" className="mt-3 block text-sm font-medium">提纲区（可选）</label>
            <textarea id="w-outline" rows={3} {...FIELDS.gradeWriting.outline} value={outline} onChange={(e) => setOutline(e.target.value)}
              placeholder={"立场：\n主体段1 论点+例子：\n主体段2 论点+例子：\n结论："}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="w-essay" className="text-sm font-medium">作文</label>
              <div className="flex items-center gap-2 text-sm">
                <span className={`inline-flex items-center gap-1 font-semibold ${mode === "exam" && remaining <= 0 ? "text-[var(--coral)]" : ""}`} role="timer" aria-label={mode === "exam" ? `剩余 ${fmtClock(Math.max(0, remaining))}` : `已用 ${fmtClock(elapsed)}`}>
                  <Timer className="h-4 w-4" aria-hidden />
                  {mode === "exam" ? (remaining >= 0 ? `剩余 ${fmtClock(remaining)}` : `超时 ${fmtClock(-remaining)}`) : `已用 ${fmtClock(elapsed)}`}
                </span>
                <button type="button" onClick={() => setRunning((r) => !r)} aria-label={running ? "暂停计时" : "开始计时"}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-3 py-1.5 text-sm font-semibold">
                  {running ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}{running ? "暂停" : "计时"}
                </button>
                <button type="button" onClick={resetTimer} aria-label="重置计时"
                  className="inline-flex items-center rounded-full bg-[var(--surface2)] px-3 py-1.5 text-sm font-semibold">
                  <RotateCcw className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
            <textarea id="w-essay" rows={14} {...FIELDS.gradeWriting.essay} value={essay}
              onChange={(e) => { setEssay(e.target.value); setConfirmSubmit(false); if (!running && elapsed === 0) setRunning(true); }}
              placeholder="在这里写作文。用空行分段。英文按词数、中文按字数统计。"
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 leading-relaxed" />
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--dim)]">
              <span className={wordCount >= tpl.minWords ? "font-semibold text-[var(--teal)]" : "font-semibold"}>
                {wordCount} 词/字（目标 {tpl.wordsLabel}）
              </span>
              <span>{paragraphCount} 段</span>
              <span className="h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-[var(--surface2)]" role="img" aria-label={`字数进度 ${Math.min(100, Math.round((wordCount / tpl.minWords) * 100))}%`}>
                <span className={`block h-full ${wordCount >= tpl.minWords ? "bg-[var(--teal)]" : "bg-[var(--amber)]"}`}
                  style={{ width: `${Math.min(100, (wordCount / tpl.minWords) * 100)}%` }} />
              </span>
            </div>

            {(blockers.length > 0 || warnings.length > 0) && essay.trim() && (
              <div className="mt-4 rounded-lg bg-[var(--amber-bg)] px-3 py-2.5 text-sm text-[var(--amber)]" role="status" aria-label="提交前检查">
                <p className="font-semibold">提交前检查</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {[...blockers, ...warnings].map((w) => <li key={w}>{w}</li>)}
                </ul>
              </div>
            )}
            <button type="button" disabled={grade.isPending} onClick={submit}
              className="mt-4 w-full rounded-full bg-[var(--accent)] py-3.5 font-semibold text-[var(--on-accent)] disabled:opacity-60">
              {grade.isPending
                ? <Spinner label="AI 批改中（逐句批注+范文，约 1-2 分钟）…" />
                : confirmSubmit && warnings.length ? "我已确认，仍要提交批改" : "提交批改"}
            </button>
            <button type="button" onClick={newDraft} className="mt-2 w-full rounded-full bg-[var(--surface2)] py-2.5 text-sm font-semibold">
              新建草稿（当前草稿已自动保存）
            </button>
          </section>

          {drafts.length > 0 && (
            <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="我的草稿">
              <h2 className="font-serif-cn text-lg font-bold">我的草稿（{drafts.length}）</h2>
              <ul className="mt-3 divide-y divide-[var(--border)]">
                {drafts.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{writingTplOf(d.template).label}{d.parentAttemptId ? " · 第二稿" : ""}</span>
                      <span className="block truncate text-xs text-[var(--dim)]">
                        {d.prompt.slice(0, 60) || "（未填题目）"} · {countWordsClient(d.essay)} 词/字 · {fmtDate(d.updatedAt)} 更新
                      </span>
                    </span>
                    <button type="button" onClick={() => loadDraft(d)} className="shrink-0 rounded-full bg-[var(--teal-bg)] px-4 py-2 text-sm font-semibold text-[var(--teal)]">继续写</button>
                    <button type="button" aria-label={`删除草稿 ${writingTplOf(d.template).label}`} disabled={deleteDraft.isPending}
                      onClick={() => deleteDraft.mutate(d.id)} className="shrink-0 rounded-full bg-[var(--surface2)] p-2 text-[var(--coral)]">
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function writingReportText(a: WritingAttempt): string {
  const f = a.feedback;
  const lines = [
    `【写作批改报告】${a.templateLabel} · ${new Date(a.createdAt).toLocaleString("zh-CN")}`,
    `AI 预估分：${a.scoreLabel}（区间 ${f.scoreRange}，非官方成绩）· ${a.wordCount} 词/字 · 批注 ${a.errorCount} 处`,
    a.targetScore ? `目标分：${a.targetScore}。${f.targetGap}` : f.targetGap,
    "", "【题目】", a.prompt, "", "【我的作文】", a.essay, "",
    "【总评】", f.summary, "",
    "【分项分】", ...f.dimensions.map((d) => `- ${d.name}：${d.scoreLabel}。${d.comment}`), "",
    "【最优先的 3 个问题】", ...f.topIssues.map((t, i) => `${i + 1}. ${t.title}：${t.detail}`), "",
    "【逐句批注】", ...f.annotations.map((x) => `- [${x.severity}·${x.issueType}] ${x.original}\n  改后：${x.corrected}\n  解释：${x.explanationZh}${x.alternative ? `\n  更自然：${x.alternative}` : ""}`), "",
    "【修订版（保留原意）】", f.revisedVersion, "",
    "【目标分范文】", f.modelEssay, "", "范文为什么得分：", f.modelNotes, "",
    "【下一次重点】", f.nextFocus,
  ];
  return lines.join("\n");
}

function WritingHistory({ attempts, loading, onView, onSecondDraft, onNew }: {
  attempts: WritingAttempt[]; loading: boolean;
  onView: (a: WritingAttempt) => void; onSecondDraft: (a: WritingAttempt) => void; onNew: () => void;
}) {
  const qc = useQueryClient();
  const [notice, setNotice] = useState("");
  const del = useMutation({
    mutationFn: (id: number) => api.deleteWritingAttempt({ id }),
    onSuccess: () => { qc.invalidateQueries(); setNotice("已删除这篇批改记录。"); },
    onError: (e) => setNotice(errMsg(e)),
  });
  const versionOf = (a: WritingAttempt): number => {
    let v = 1; let cur: WritingAttempt | undefined = a;
    const seen = new Set<number>();
    while (cur?.parentId && !seen.has(cur.id)) {
      seen.add(cur.id);
      cur = attempts.find((x) => x.id === cur!.parentId);
      if (cur) v += 1;
    }
    return v;
  };
  if (loading) return <p className="py-16 text-center text-[var(--dim)]"><Spinner label="加载写作历史…" /></p>;
  if (!attempts.length) return (
    <div className="mt-5 rounded-[var(--radius)] bg-[var(--surface)] p-6 text-center">
      <PenLine className="mx-auto h-8 w-8 text-[var(--teal)]" aria-hidden />
      <p className="mt-2 font-semibold">还没有批改记录</p>
      <p className="mt-1 text-sm text-[var(--dim)]">写第一篇作文，批改结果、分数趋势和第二稿对比都会保存在这里。</p>
      <button type="button" onClick={onNew} className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]">开始写作</button>
    </div>
  );
  const trend = [...attempts].slice(0, 12).reverse();
  return (
    <div className="mt-5 space-y-5">
      {notice && <p className="rounded-lg bg-[var(--teal-bg)] px-3 py-2 text-sm text-[var(--teal)]" role="status">{notice}</p>}
      {trend.length > 1 && (
        <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="写作预估分趋势">
          <h2 className="font-serif-cn text-lg font-bold">预估分趋势（按满分比例）</h2>
          <div className="mt-3 flex h-28 items-end gap-1.5">
            {trend.map((a) => (
              <div key={a.id} className="flex flex-1 flex-col items-center gap-1"
                title={`${a.templateLabel} ${fmtDate(a.createdAt)}：预估 ${a.scoreLabel}`}>
                <span className="text-[10px] font-semibold">{a.scoreRatio !== null ? Math.round(a.scoreRatio * 100) : ""}</span>
                <div className="w-full rounded-t-md bg-[var(--teal)]" style={{ height: `${Math.max(6, (a.scoreRatio ?? 0) * 76)}px` }}
                  role="img" aria-label={`${a.templateLabel} 预估 ${a.scoreLabel}`} />
                <span className="text-[10px] text-[var(--dim)]">{fmtDate(a.createdAt)}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-[var(--dim)]">不同考试满分不同，柱高为预估分占满分的比例，仅供看趋势。</p>
        </section>
      )}
      <ul className="space-y-3">
        {attempts.map((a) => (
          <li key={a.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold">{a.templateLabel}
                  {versionOf(a) > 1 && <span className="ml-2 rounded-full bg-[var(--amber-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--amber)]">第 {versionOf(a)} 稿</span>}
                </p>
                <p className="mt-0.5 text-xs text-[var(--dim)]">
                  {categoryLabel(a.category)} · {fmtDate(a.createdAt)} · {a.mode === "exam" ? "限时" : "练习"}
                  {a.durationSec ? ` · 用时 ${Math.round(a.durationSec / 60)} 分钟` : ""} · {a.wordCount} 词/字 · 批注 {a.errorCount} 处
                </p>
                <p className="mt-1 line-clamp-2 text-sm text-[var(--dim)]">{a.prompt}</p>
              </div>
              <span className="shrink-0 rounded-xl bg-[var(--teal-bg)] px-3 py-2 text-center">
                <span className="block text-xs text-[var(--teal)]">AI 预估</span>
                <span className="block font-bold text-[var(--teal)]">{a.scoreLabel}</span>
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => onView(a)} className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]">查看批改</button>
              <button type="button" onClick={() => onSecondDraft(a)} className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-semibold">写下一稿</button>
              <button type="button" aria-label={`复制 ${a.templateLabel} 批改报告`}
                onClick={async () => setNotice(await copyText(writingReportText(a)) ? "批改报告已复制。" : "复制失败，请打开批改后用导出。")}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-3 py-2 text-sm font-semibold">
                <Copy className="h-4 w-4" aria-hidden />复制
              </button>
              <button type="button" aria-label={`导出 ${a.templateLabel} 批改报告`}
                onClick={() => downloadText(`写作批改-${a.templateLabel}-${a.id}.txt`, writingReportText(a))}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-3 py-2 text-sm font-semibold">
                <Download className="h-4 w-4" aria-hidden />导出
              </button>
              <button type="button" aria-label={`删除 ${a.templateLabel} 批改记录`} disabled={del.isPending}
                onClick={() => del.mutate(a.id)} className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-3 py-2 text-sm font-semibold text-[var(--coral)]">
                <Trash2 className="h-4 w-4" aria-hidden />删除
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function WritingFeedbackView({ attempt: a, parent, go, onSecondDraft, onDeleted }: {
  attempt: WritingAttempt; parent: WritingAttempt | null;
  go: (v: View) => void; onSecondDraft: () => void; onDeleted: () => void;
}) {
  const qc = useQueryClient();
  const f = a.feedback;
  const [lang, setLang] = useState<"zh" | "en">("zh");
  const [sevFilter, setSevFilter] = useState<"全部" | "高" | "中" | "低">("全部");
  const [textTab, setTextTab] = useState<"revised" | "model" | "original">("revised");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [drillAnswers, setDrillAnswers] = useState<Record<number, string>>({});
  const [drillShown, setDrillShown] = useState<Record<number, boolean>>({});
  const [selectedUpgrades, setSelectedUpgrades] = useState<Set<number>>(() => new Set(f.vocab.upgrades.map((_, i) => i)));

  const toCards = useMutation({
    mutationFn: (cards: { front: string; back: string; topic: string }[]) => api.writingToFlashcards({ attemptId: a.id, cards }),
    onSuccess: (r) => { qc.invalidateQueries(); setNotice(`已加入 ${r.added} 张记忆卡片，会按间隔重复出现在今日复习中。`); setError(""); },
    onError: (e) => setError(errMsg(e)),
  });
  const drill = useMutation({
    mutationFn: () => api.writingErrorDrill({ attemptId: a.id, count: 8 }),
    onSuccess: ({ setId }) => { qc.invalidateQueries(); go({ name: "quiz", setId }); },
    onError: (e) => setError(errMsg(e)),
  });
  const del = useMutation({
    mutationFn: () => api.deleteWritingAttempt({ id: a.id }),
    onSuccess: () => { qc.invalidateQueries(); onDeleted(); },
    onError: (e) => setError(errMsg(e)),
  });

  const sevColor = (s: string) => s === "高" ? "bg-[var(--coral-bg)] text-[var(--coral)]" : s === "中" ? "bg-[var(--amber-bg)] text-[var(--amber)]" : "bg-[var(--surface2)] text-[var(--dim)]";
  const annotations = f.annotations.filter((x) => sevFilter === "全部" || x.severity === sevFilter);
  const dimChanges = parent ? f.dimensions.map((d) => {
    const prev = parent.feedback.dimensions.find((p) => p.name === d.name);
    return prev ? { name: d.name, from: prev.scoreLabel, to: d.scoreLabel, delta: d.scoreValue - prev.scoreValue } : null;
  }).filter((x): x is { name: string; from: string; to: string; delta: number } => x !== null) : [];

  return (
    <div className="mt-5 space-y-5">
      {notice && <p className="rounded-lg bg-[var(--teal-bg)] px-3 py-2 text-sm text-[var(--teal)]" role="status">{notice}</p>}
      {error && <ErrorNote text={error} />}

      <div className="flex justify-end">
        <ShareButton target={{ kind: "writing", refId: a.id, title: `${a.templateLabel} · ${a.scoreLabel}` }} label="分享写作题目/批改" />
      </div>
      <section className="rounded-[var(--radius)] bg-[var(--accent)] p-5 text-[var(--on-accent)]" aria-label="批改总评">
        <p className="text-sm opacity-80">{a.templateLabel} · {a.mode === "exam" ? "限时考试" : "不限时练习"}{a.durationSec ? ` · 用时 ${Math.round(a.durationSec / 60)} 分钟` : ""} · {a.wordCount} 词/字</p>
        <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-1">
          <p className="font-serif-cn text-4xl font-bold">{a.scoreLabel}</p>
          <p className="pb-1 text-sm opacity-85">AI 预估区间 {f.scoreRange}（非官方成绩）{a.targetScore ? ` · 目标 ${a.targetScore}` : ""}</p>
        </div>
        <p className="mt-2 leading-relaxed">{f.summary}</p>
        {f.targetGap && <p className="mt-2 rounded-lg bg-white/10 px-3 py-2 text-sm">{f.targetGap}</p>}
        {parent && (
          <div className="mt-3 rounded-lg bg-white/10 px-3 py-2.5 text-sm" aria-label="与上一稿对比">
            <p className="font-semibold">与上一稿对比</p>
            <ul className="mt-1 space-y-0.5">
              <li>预估分：{parent.scoreLabel} → {a.scoreLabel}</li>
              <li>批注问题：{parent.errorCount} 处 → {a.errorCount} 处（{a.errorCount <= parent.errorCount ? `减少 ${parent.errorCount - a.errorCount}` : `增加 ${a.errorCount - parent.errorCount}`}）</li>
              <li>字数：{parent.wordCount} → {a.wordCount} 词/字</li>
              {dimChanges.map((d) => (
                <li key={d.name}>{d.name}：{d.from} → {d.to}{d.delta !== 0 ? `（${d.delta > 0 ? "+" : ""}${Math.round(d.delta * 10) / 10}）` : "（持平）"}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="分项分">
        <h2 className="font-serif-cn text-lg font-bold">分项分（按评分标准）</h2>
        <ul className="mt-3 space-y-4">
          {f.dimensions.map((d) => {
            const ratio = d.maxValue ? Math.max(0, Math.min(1, d.scoreValue / d.maxValue)) : 0;
            return (
              <li key={d.name}>
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold">{d.name}</span>
                  <span className="font-bold text-[var(--teal)]">{d.scoreLabel}</span>
                </div>
                <span className="mt-1 block h-2 overflow-hidden rounded-full bg-[var(--surface2)]" role="img" aria-label={`${d.name} ${d.scoreLabel}`}>
                  <span className={`block h-full ${ratio >= 0.75 ? "bg-[var(--teal)]" : ratio >= 0.55 ? "bg-[var(--amber)]" : "bg-[var(--coral)]"}`} style={{ width: `${ratio * 100}%` }} />
                </span>
                <p className="mt-1 text-sm text-[var(--dim)]">{d.comment}</p>
              </li>
            );
          })}
        </ul>
        {f.topIssues.length > 0 && (
          <>
            <h3 className="mt-5 font-bold">最优先解决的 {f.topIssues.length} 个问题</h3>
            <ol className="mt-2 space-y-2">
              {f.topIssues.map((t, i) => (
                <li key={t.title} className="rounded-lg bg-[var(--coral-bg)] px-3 py-2.5 text-sm">
                  <strong>{i + 1}. {t.title}</strong>
                  <span className="mt-0.5 block">{t.detail}</span>
                </li>
              ))}
            </ol>
          </>
        )}
        {f.errorTags.length > 0 && (
          <p className="mt-3 text-sm text-[var(--dim)]">错误类型统计：{f.errorTags.map((e) => `${e.tag} ×${e.count}`).join(" · ")}</p>
        )}
      </section>

      <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="结构分析段落地图">
        <h2 className="font-serif-cn text-lg font-bold">结构分析 · 段落地图</h2>
        <div className="mt-3 rounded-lg bg-[var(--teal-bg)] px-3 py-2.5 text-sm">
          <p><strong>Thesis 论点：</strong>{f.structure.thesis || "（未找到明确论点）"}</p>
          <p className="mt-1 text-[var(--dim)]">{f.structure.thesisComment}</p>
        </div>
        <ol className="mt-3 space-y-0">
          {f.structure.paragraphs.map((p, i) => (
            <li key={i} className="relative pb-4 pl-8 last:pb-0">
              {i < f.structure.paragraphs.length - 1 && <span className="absolute bottom-0 left-[11px] top-6 w-0.5 bg-[var(--border)]" aria-hidden />}
              <span className="absolute left-0 top-0 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-bold text-[var(--on-accent)]" aria-hidden>{i + 1}</span>
              <p className="font-semibold">{p.role}</p>
              <p className="mt-0.5 text-sm italic text-[var(--dim)]">“{p.topicSentence}”</p>
              <p className="mt-0.5 text-sm">{p.comment}</p>
              <p className={`mt-0.5 text-sm ${p.logicGap.includes("无明显") ? "text-[var(--teal)]" : "text-[var(--coral)]"}`}>逻辑缺口：{p.logicGap}</p>
            </li>
          ))}
        </ol>
        {f.structure.argumentChain && <p className="mt-3 text-sm"><strong>论证链：</strong>{f.structure.argumentChain}</p>}
        {f.structure.overallComment && <p className="mt-1 text-sm text-[var(--dim)]">{f.structure.overallComment}</p>}
      </section>

      <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="逐句批注">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif-cn text-lg font-bold">逐句批注（{f.annotations.length} 处）</h2>
          <button type="button" onClick={() => setLang((l) => (l === "zh" ? "en" : "zh"))} aria-pressed={lang === "en"}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-3 py-1.5 text-sm font-semibold">
            <Languages className="h-4 w-4" aria-hidden />{lang === "zh" ? "切换英文解释" : "切换中文解释"}
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="按严重程度筛选批注">
          {(["全部", "高", "中", "低"] as const).map((s) => (
            <button key={s} type="button" aria-pressed={sevFilter === s} onClick={() => setSevFilter(s)}
              className={`rounded-full px-3.5 py-1.5 text-sm ${sevFilter === s ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
              {s}{s === "全部" ? ` ${f.annotations.length}` : ` ${f.annotations.filter((x) => x.severity === s).length}`}
            </button>
          ))}
        </div>
        <ul className="mt-3 space-y-3">
          {annotations.map((x, i) => (
            <li key={i} className="rounded-lg border border-[var(--border)] p-3.5">
              <p className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${sevColor(x.severity)}`}>{x.severity} · {x.issueType}</span>
              </p>
              <p className="mt-2 rounded bg-[var(--coral-bg)] px-2.5 py-1.5 text-sm line-through decoration-[var(--coral)]/50">{x.original}</p>
              <p className="mt-1.5 rounded bg-[var(--teal-bg)] px-2.5 py-1.5 text-sm font-medium">{x.corrected}</p>
              {x.alternative && <p className="mt-1.5 text-sm"><span className="font-semibold text-[var(--teal)]">更自然：</span>{x.alternative}</p>}
              <p className="mt-1.5 text-sm text-[var(--dim)]">{lang === "zh" ? x.explanationZh : (x.explanationEn || x.explanationZh)}</p>
            </li>
          ))}
        </ul>
        {annotations.length === 0 && <p className="mt-3 text-sm text-[var(--dim)]">这个严重程度下没有批注。</p>}
        <button type="button" disabled={toCards.isPending || !f.annotations.some((x) => x.severity === "高")}
          onClick={() => toCards.mutate(f.annotations.filter((x) => x.severity === "高").slice(0, 10).map((x) => ({
            front: `改错（${x.issueType}）：${x.original}`,
            back: `${x.corrected}\n${x.explanationZh}`,
            topic: `写作纠错 · ${x.issueType}`,
          })))}
          className="mt-4 w-full rounded-full bg-[var(--surface2)] py-2.5 text-sm font-semibold disabled:opacity-50">
          {toCards.isPending ? <Spinner label="加入卡片中…" /> : "把高严重程度错误加入记忆卡片"}
        </button>
      </section>

      <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="词汇与句式升级">
        <h2 className="font-serif-cn text-lg font-bold">词汇与句式升级</h2>
        {f.vocab.sentenceVariety && <p className="mt-2 text-sm text-[var(--dim)]">{f.vocab.sentenceVariety}</p>}
        {f.vocab.repeated.length > 0 && (
          <div className="mt-3">
            <h3 className="font-semibold">重复 / 基础词</h3>
            <ul className="mt-1.5 space-y-1 text-sm">
              {f.vocab.repeated.map((r) => <li key={r.word}><strong>{r.word}</strong> → {r.suggestion}</li>)}
            </ul>
          </div>
        )}
        {f.vocab.upgrades.length > 0 && (
          <div className="mt-4">
            <h3 className="font-semibold">表达升级（勾选后一键加入记忆卡片）</h3>
            <ul className="mt-2 space-y-2">
              {f.vocab.upgrades.map((u, i) => (
                <li key={i}>
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg bg-[var(--surface2)] px-3 py-2.5 text-sm">
                    <input type="checkbox" checked={selectedUpgrades.has(i)} className="mt-1 h-4 w-4 shrink-0"
                      aria-label={`选择升级表达 ${u.better}`}
                      onChange={(e) => setSelectedUpgrades((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(i); else next.delete(i);
                        return next;
                      })} />
                    <span><span className="text-[var(--dim)] line-through">{u.original}</span> → <strong>{u.better}</strong>
                      <span className="block text-[var(--dim)]">{u.note}</span></span>
                  </label>
                </li>
              ))}
            </ul>
            <button type="button" disabled={toCards.isPending || selectedUpgrades.size === 0}
              onClick={() => toCards.mutate([...selectedUpgrades].map((i) => f.vocab.upgrades[i]!).filter(Boolean).map((u) => ({
                front: `升级表达：${u.original}`,
                back: `${u.better}\n${u.note}`,
                topic: `写作表达 · ${a.templateLabel}`,
              })))}
              className="mt-3 w-full rounded-full bg-[var(--teal-bg)] py-2.5 text-sm font-semibold text-[var(--teal)] disabled:opacity-50">
              {toCards.isPending ? <Spinner label="加入卡片中…" /> : `把选中的 ${selectedUpgrades.size} 个表达加入记忆卡片`}
            </button>
          </div>
        )}
        {f.vocab.collocations.length > 0 && (
          <div className="mt-4">
            <h3 className="font-semibold">可直接套用的搭配</h3>
            <p className="mt-1.5 flex flex-wrap gap-1.5">
              {f.vocab.collocations.map((c) => <span key={c} className="rounded-full bg-[var(--surface2)] px-3 py-1 text-sm">{c}</span>)}
            </p>
          </div>
        )}
      </section>

      <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="修订版与范文">
        <div className="grid grid-cols-3 gap-1 rounded-full bg-[var(--surface2)] p-1" role="tablist" aria-label="选择文本版本">
          {([["revised", "修订版（保留原意）"], ["model", "目标分范文"], ["original", "我的原文"]] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={textTab === key} onClick={() => setTextTab(key)}
              className={`rounded-full px-1 py-2 text-[13px] font-semibold leading-tight ${textTab === key ? "bg-[var(--surface)] shadow-sm" : "text-[var(--dim)]"}`}>{label}</button>
          ))}
        </div>
        <div className="mt-3 whitespace-pre-wrap leading-relaxed">
          {textTab === "revised" ? f.revisedVersion : textTab === "model" ? f.modelEssay : a.essay}
        </div>
        {textTab === "model" && f.modelNotes && (
          <p className="mt-3 rounded-lg bg-[var(--teal-bg)] px-3 py-2.5 text-sm"><strong>范文为什么得分：</strong>{f.modelNotes}</p>
        )}
        <button type="button"
          onClick={async () => setNotice(await copyText(textTab === "revised" ? f.revisedVersion : textTab === "model" ? f.modelEssay : a.essay) ? "已复制当前文本。" : "复制失败，请长按选择文本。")}
          className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-semibold">
          <Copy className="h-4 w-4" aria-hidden />复制当前文本
        </button>
        {(f.outlineSuggestion.length > 0 || f.evidenceIdeas.length > 0 || f.connectors.length > 0) && (
          <div className="mt-5 space-y-3 text-sm">
            {f.outlineSuggestion.length > 0 && (
              <div><h3 className="font-semibold">重写提纲</h3>
                <ol className="mt-1 list-decimal space-y-0.5 pl-5">{f.outlineSuggestion.map((s) => <li key={s}>{s}</li>)}</ol></div>
            )}
            {f.evidenceIdeas.length > 0 && (
              <div><h3 className="font-semibold">可用论据</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">{f.evidenceIdeas.map((s) => <li key={s}>{s}</li>)}</ul></div>
            )}
            {f.connectors.length > 0 && (
              <div><h3 className="font-semibold">连接词</h3>
                <ul className="mt-1 space-y-0.5">{f.connectors.map((c) => <li key={c.phrase}><strong>{c.phrase}</strong> — {c.use}</li>)}</ul></div>
            )}
          </div>
        )}
      </section>

      {f.microDrills.length > 0 && (
        <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="针对性微练习">
          <h2 className="font-serif-cn text-lg font-bold">针对性微练习</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">根据这篇作文的高频错误生成。先自己答，再看参考答案。</p>
          <ol className="mt-3 space-y-4">
            {f.microDrills.map((d, i) => (
              <li key={i} className="rounded-lg border border-[var(--border)] p-3.5">
                <p className="text-sm"><span className="mr-2 rounded-full bg-[var(--amber-bg)] px-2 py-0.5 text-xs font-bold text-[var(--amber)]">{d.type}</span>{d.instruction}</p>
                <p className="mt-1.5 font-medium">{d.question}</p>
                <label htmlFor={`drill-${a.id}-${i}`} className="sr-only">微练习 {i + 1} 的答案</label>
                <textarea id={`drill-${a.id}-${i}`} rows={2} value={drillAnswers[i] ?? ""}
                  onChange={(e) => setDrillAnswers((prev) => ({ ...prev, [i]: e.target.value }))}
                  placeholder="写下你的答案…" className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2" />
                <button type="button" aria-expanded={!!drillShown[i]}
                  onClick={() => setDrillShown((prev) => ({ ...prev, [i]: !prev[i] }))}
                  className="mt-2 rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-semibold">
                  {drillShown[i] ? "隐藏参考答案" : "查看参考答案"}
                </button>
                {drillShown[i] && (
                  <div className="mt-2 rounded-lg bg-[var(--teal-bg)] px-3 py-2.5 text-sm">
                    <p><strong>参考答案：</strong>{d.answer}</p>
                    <p className="mt-0.5 text-[var(--dim)]">{d.explanation}</p>
                  </div>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="下一步">
        <p className="text-sm"><strong>下一次重点：</strong>{f.nextFocus}</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={onSecondDraft} className="rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)]">按批注写下一稿并对比</button>
          <button type="button" disabled={drill.isPending} onClick={() => { setError(""); drill.mutate(); }}
            className="rounded-full bg-[var(--teal-bg)] py-3 font-semibold text-[var(--teal)] disabled:opacity-60">
            {drill.isPending ? <Spinner label="生成专项题中…" /> : "高频错误生成专项练习"}
          </button>
          <button type="button" onClick={async () => setNotice(await copyText(writingReportText(a)) ? "完整批改报告已复制。" : "复制失败，请用导出。")}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--surface2)] py-3 text-sm font-semibold">
            <Copy className="h-4 w-4" aria-hidden />复制完整报告
          </button>
          <button type="button" onClick={() => downloadText(`写作批改-${a.templateLabel}-${a.id}.txt`, writingReportText(a))}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--surface2)] py-3 text-sm font-semibold">
            <Download className="h-4 w-4" aria-hidden />导出报告 .txt
          </button>
        </div>
        <button type="button" disabled={del.isPending} onClick={() => del.mutate()}
          className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[var(--coral)]">
          <Trash2 className="h-4 w-4" aria-hidden />删除这篇批改记录
        </button>
      </section>
    </div>
  );
}


/* ---------------- Account / profiles / sharing / groups ---------------- */

type Account = ApiResponse<typeof api, "getAccount">;
type Profile = Account["profiles"][number];
type ShareKind = "material" | "guide" | "cards" | "set" | "listening" | "writing" | "progress";
type ShareTarget = { kind: ShareKind; refId: number; title: string };
type SharePreview = ApiResponse<typeof api, "previewShare">["preview"];

const ShareContext = createContext<(t: ShareTarget) => void>(() => undefined);
const useShare = () => useContext(ShareContext);

const PERM_LABEL: Record<string, string> = {
  view: "仅查看", copy: "查看并复制到我的档案", practice: "一起练习（复制后练习）",
};
const SHARE_KIND_LABEL_CLIENT: Record<string, string> = {
  material: "学习资料", guide: "复习指南", cards: "记忆卡片组", set: "练习/模拟考试",
  listening: "听力练习", writing: "写作题目/批改", progress: "学习进度报告",
};
const PROFILE_COLORS = ["#111111", "#c81e1e", "#e8590c", "#f08c00", "#2f9e44", "#0e7c7b", "#1971c2", "#5b4bc4", "#a61e4d", "#868e96"];

function Avatar({ profile, size = 40, guestInitial = "客" }: { profile: Profile | null; size?: number; guestInitial?: string }) {
  if (profile?.googleAvatarUrl) {
    return <img src={profile.googleAvatarUrl} alt={`${profile.name} 的头像`} width={size} height={size}
      className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span aria-hidden className="flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{ width: size, height: size, backgroundColor: profile?.color ?? "#6b7086", fontSize: size * 0.42 }}>
      {profile ? profile.name.trim().slice(0, 1).toUpperCase() : guestInitial}
    </span>
  );
}

function ShareButton({ target, label = "分享", className = "" }: {
  target: ShareTarget; label?: string; className?: string;
}) {
  const openShare = useShare();
  return (
    <button type="button" onClick={() => openShare(target)} aria-label={`分享${target.title}`}
      className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--surface2)] px-3.5 py-2 text-sm font-semibold ${className}`}>
      <Share2 className="h-4 w-4" aria-hidden />{label}
    </button>
  );
}

type IncludeState = {
  guide: boolean; cards: boolean; answers: boolean; transcript: boolean;
  essay: boolean; feedback: boolean; mistakes: boolean; progress: boolean; audio: boolean;
};
const EMPTY_INCLUDE: IncludeState = {
  guide: false, cards: false, answers: false, transcript: false,
  essay: false, feedback: false, mistakes: false, progress: false, audio: false,
};

function includeOptionsFor(kind: ShareKind): { key: keyof IncludeState; label: string; sensitive?: boolean }[] {
  switch (kind) {
    case "material": return [
      { key: "guide", label: "同时包含复习指南" },
      { key: "cards", label: "同时包含记忆卡片" },
    ];
    case "guide": return [{ key: "cards", label: "同时包含记忆卡片" }];
    case "set": return [{ key: "answers", label: "包含答案与讲解（敏感，默认不含；不含时交卷后才显示）", sensitive: true }];
    case "listening": return [
      { key: "transcript", label: "在预览中包含听力稿（敏感，默认不含）", sensitive: true },
      { key: "audio", label: "包含我上传的音频文件（敏感，默认不含）", sensitive: true },
    ];
    case "writing": return [
      { key: "essay", label: "包含作文原文（敏感，默认只分享题目）", sensitive: true },
      { key: "feedback", label: "包含批改摘要与分项分（敏感，默认不含）", sensitive: true },
    ];
    case "progress": return [
      { key: "mistakes", label: "同时包含薄弱知识点/错题概况（敏感，默认不含）", sensitive: true },
    ];
    default: return [];
  }
}

function ShareDialog({ target, account, onClose, go }: {
  target: ShareTarget; account: Account | undefined; onClose: () => void; go: (v: View) => void;
}) {
  const qc = useQueryClient();
  const active = account?.profiles.find((p) => p.id === account.activeProfileId) ?? null;
  const [permission, setPermission] = useState<"view" | "copy" | "practice">(
    target.kind === "progress" ? "view"
      : ((active?.privacy.defaultSharePermission as "view" | "copy" | "practice") ?? "view"));
  const [expiryDays, setExpiryDays] = useState(7);
  const [include, setInclude] = useState<IncludeState>(EMPTY_INCLUDE);
  const [result, setResult] = useState<ApiResponse<typeof api, "createShare"> | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [groupId, setGroupId] = useState<number | null>(null);
  const groups = useQuery({ queryKey: ["groups"], queryFn: () => api.listGroups({}) });

  const create = useMutation({
    mutationFn: () => api.createShare({
      kind: target.kind, refId: target.refId,
      permission: target.kind === "progress" ? "view" : permission,
      expiryDays, include,
    }),
    onSuccess: (r) => { setResult(r); qc.invalidateQueries({ queryKey: ["shares"] }); },
    onError: (e) => setError(errMsg(e)),
  });
  const toGroup = useMutation({
    mutationFn: () => {
      if (!groupId) throw new Error("请先选择要分享到的小组。");
      return api.shareToGroup({
        groupId, kind: target.kind, refId: target.refId,
        permission: target.kind === "progress" ? "view" : permission, include,
      });
    },
    onSuccess: () => { setNotice("已分享到小组，成员可在「我的 → 学习小组」里预览。"); qc.invalidateQueries({ queryKey: ["groups"] }); },
    onError: (e) => setError(errMsg(e)),
  });

  return (
    <div className="anim-fade fixed inset-0 z-40 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      role="dialog" aria-modal="true" aria-label={`分享${target.title}`}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif-cn text-xl font-bold">分享{SHARE_KIND_LABEL_CLIENT[target.kind]}</h2>
            <p className="mt-0.5 text-sm text-[var(--dim)]">《{target.title}》· 默认私有，只有拿到分享码的人能看到。</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭分享" className="rounded-full bg-[var(--surface2)] p-2">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        {!active ? (
          <div className="mt-4">
            <p className="text-sm leading-relaxed">游客模式不能创建分享。请先创建或选择一个学习者档案。</p>
            <button type="button" onClick={() => { onClose(); go({ name: "account" }); }}
              className="mt-3 rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]">
              去「我的」创建档案
            </button>
          </div>
        ) : result ? (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-[var(--teal)]" role="status">分享已创建。分享码只显示这一次，请现在复制保存。</p>
            <p className="rounded-[var(--radius)] bg-[var(--surface2)] px-4 py-4 text-center font-mono text-2xl font-bold tracking-widest">
              {result.code}
            </p>
            <p className="text-sm text-[var(--dim)]">
              权限：{PERM_LABEL[result.permission]}
              {result.expiresAt ? ` · 有效期至 ${new Date(result.expiresAt).toLocaleDateString("zh-CN")}` : " · 长期有效"}
              。可在「我的 → 我的分享」里随时撤销，撤销后分享码立即失效。
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--accent)] py-2.5 font-semibold text-[var(--on-accent)]"
                onClick={async () => setNotice(await copyText(result.code) ? "分享码已复制。" : "复制失败，请长按上方分享码手动复制。")}>
                <Copy className="h-4 w-4" aria-hidden />复制分享码
              </button>
              <button type="button" className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--surface2)] py-2.5 font-semibold"
                onClick={async () => setNotice(await copyText(result.summaryText) ? "文本摘要（含分享码）已复制，可粘贴发给同学。" : "复制失败，请改用导出文件。")}>
                <Copy className="h-4 w-4" aria-hidden />复制文本摘要
              </button>
              <button type="button" className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--surface2)] py-2.5 font-semibold"
                onClick={() => downloadText(`share-${result.code}.txt`, result.summaryText)}>
                <Download className="h-4 w-4" aria-hidden />导出分享文件（.txt）
              </button>
            </div>
            <p className="rounded-lg bg-[var(--amber-bg)] px-3 py-2 text-xs leading-relaxed text-[var(--amber)]">
              关于链接：本站是公开网站，接收者打开本站网址后，
              再到「我的」输入分享码预览{result.permission === "view" ? "" : "并导入"}；分享码与导出文件是可靠方式。
            </p>
            {notice && <p className="text-sm text-[var(--teal)]" role="status">{notice}</p>}
            <button type="button" onClick={onClose} className="w-full rounded-full bg-[var(--surface2)] py-2.5 font-semibold">完成</button>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <fieldset>
              <legend className="text-sm font-semibold">接收者权限</legend>
              <div className="mt-2 space-y-2">
                {(["view", "copy", "practice"] as const).map((p) => (
                  <label key={p} className="flex items-center gap-2 rounded-lg bg-[var(--surface2)] px-3 py-2.5 text-sm">
                    <input type="radio" name="share-permission" value={p}
                      checked={(target.kind === "progress" ? "view" : permission) === p}
                      disabled={target.kind === "progress" && p !== "view"}
                      onChange={() => setPermission(p)} />
                    {PERM_LABEL[p]}
                    {target.kind === "progress" && p !== "view" && <span className="text-xs text-[var(--dim)]">（进度报告只能查看）</span>}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor="share-expiry" className="text-sm font-semibold">有效期</label>
              <select id="share-expiry" value={expiryDays} onChange={(e) => setExpiryDays(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
                <option value={1}>1 天</option>
                <option value={7}>7 天</option>
                <option value={30}>30 天</option>
                <option value={0}>长期（直到手动撤销）</option>
              </select>
            </div>
            {includeOptionsFor(target.kind).length > 0 && (
              <fieldset>
                <legend className="text-sm font-semibold">包含内容（敏感内容默认不包含，需单独勾选）</legend>
                <div className="mt-2 space-y-2">
                  {includeOptionsFor(target.kind).map((opt) => (
                    <label key={opt.key} className="flex items-start gap-2 rounded-lg bg-[var(--surface2)] px-3 py-2.5 text-sm">
                      <input type="checkbox" className="mt-0.5" checked={include[opt.key]}
                        onChange={(e) => setInclude((v) => ({ ...v, [opt.key]: e.target.checked }))} />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {target.kind === "set" && (
              <p className="text-xs text-[var(--dim)]">题集默认不带答案：接收者导入练习并交卷后，才会看到答案与讲解。</p>
            )}
            {target.kind === "writing" && (
              <p className="text-xs text-[var(--dim)]">写作分享默认只包含题目；作文原文与批改结果需在上方单独勾选。</p>
            )}
            {error && <ErrorNote text={error} />}
            {notice && <p className="text-sm text-[var(--teal)]" role="status">{notice}</p>}
            <button type="button" disabled={create.isPending}
              onClick={() => { setError(""); create.mutate(); }}
              className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
              {create.isPending ? <Spinner label="生成分享码…" /> : "生成分享码"}
            </button>
            {(groups.data?.groups.length ?? 0) > 0 && (
              <div className="rounded-[var(--radius)] bg-[var(--surface2)] p-3">
                <label htmlFor="share-group" className="text-sm font-semibold">或直接分享到学习小组</label>
                <div className="mt-2 flex gap-2">
                  <select id="share-group" value={groupId ?? ""} onChange={(e) => setGroupId(e.target.value ? Number(e.target.value) : null)}
                    className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
                    <option value="">选择小组…</option>
                    {groups.data?.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                  <button type="button" disabled={toGroup.isPending || !groupId}
                    onClick={() => { setError(""); toGroup.mutate(); }}
                    className="shrink-0 rounded-full bg-[var(--teal-bg)] px-4 py-2.5 font-semibold text-[var(--teal)] disabled:opacity-60">
                    {toGroup.isPending ? "分享中…" : "分享到小组"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SharePreviewView({ preview, onImport, importing, importLabel }: {
  preview: SharePreview;
  onImport?: () => void; importing?: boolean; importLabel?: string;
}) {
  return (
    <div className="mt-3 rounded-[var(--radius)] bg-[var(--surface2)] p-4">
      <p className="font-semibold">{preview.kindLabel}《{preview.title}》</p>
      <p className="mt-1 text-sm text-[var(--dim)]">
        来自学习者档案：{preview.ownerName} · 权限：{PERM_LABEL[preview.permission] ?? preview.permission}
        {preview.expiresAt ? ` · 有效期至 ${new Date(preview.expiresAt).toLocaleDateString("zh-CN")}` : " · 长期有效"}
      </p>
      <div className="mt-3 max-h-80 overflow-y-auto whitespace-pre-wrap rounded-lg bg-[var(--surface)] p-3 text-sm leading-relaxed">
        {preview.lines.join("\n")}
      </div>
      {onImport && preview.canImport ? (
        <button type="button" disabled={importing} onClick={onImport}
          className="mt-3 w-full rounded-full bg-[var(--accent)] py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-60">
          {importing ? <Spinner label="导入中…" /> : (importLabel ?? "导入到我的档案（生成副本）")}
        </button>
      ) : (
        <p className="mt-3 text-sm text-[var(--dim)]">
          {preview.kind === "progress" ? "进度报告只能查看，不能导入。" : "这份分享是「仅查看」权限，不能导入到档案。"}
        </p>
      )}
    </div>
  );
}


/* ---- Email + password login UI ---- */

function EmailSection({ active, onDone, embedded = false }: {
  active: Profile | null; onDone: (msg: string) => void; embedded?: boolean;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [showChange, setShowChange] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const submit = useMutation({
    mutationFn: () => mode === "register"
      ? api.emailRegister({ email: email.trim(), password, name: name.trim() })
      : api.emailLogin({ email: email.trim(), password }),
    onSuccess: (r) => {
      safeStorage.set("emailSessionToken", r.sessionToken);
      setPassword("");
      qc.invalidateQueries();
      onDone(mode === "register"
        ? `已用邮箱注册并创建学习者档案「${r.profile.name}」，之后用同一邮箱和密码即可回到这份数据。`
        : `已用邮箱登录，回到档案「${r.profile.name}」。`);
    },
    onError: (e) => setError(errMsg(e)),
  });
  const logout = useMutation({
    mutationFn: () => api.emailLogout({ token: safeStorage.get("emailSessionToken") ?? "" }),
    onSuccess: () => {
      safeStorage.remove("emailSessionToken");
      qc.invalidateQueries();
      onDone("已退出邮箱登录并锁定档案，数据仍保存在档案中。");
    },
    onError: (e) => setError(errMsg(e)),
  });
  const change = useMutation({
    mutationFn: () => api.changePassword({ currentPassword, newPassword }),
    onSuccess: (r) => {
      safeStorage.set("emailSessionToken", r.sessionToken);
      setCurrentPassword(""); setNewPassword(""); setShowChange(false);
      qc.invalidateQueries();
      onDone("密码已修改，其他设备上的登录已失效。");
    },
    onError: (e) => setError(errMsg(e)),
  });

  const passwordField = (
    id: string, label: string, value: string, setValue: (v: string) => void,
    autoComplete: string, placeholder: string,
  ) => (
    <div>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="relative mt-1">
        <input id={id} type={showPassword ? "text" : "password"} autoComplete={autoComplete}
          value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder}
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 pr-11" />
        <button type="button" aria-label={showPassword ? "隐藏密码" : "显示密码"}
          aria-pressed={showPassword} onClick={() => setShowPassword((v) => !v)}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-2 text-[var(--dim)]">
          {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
        </button>
      </div>
    </div>
  );

  const content = (<>
      {active?.email ? (
        <div className="mt-3">
          <div className="flex items-center gap-3">
            <Avatar profile={active} size={44} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{active.name}</p>
              <p className="truncate text-sm text-[var(--dim)]">已用邮箱登录：{active.email}</p>
            </div>
          </div>
          <p className="mt-2 text-sm text-[var(--dim)]">
            换设备时用同一邮箱和密码登录即可回到这份档案与数据。密码只以加盐哈希保存在服务端。
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" aria-expanded={showChange} onClick={() => setShowChange((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface2)] px-4 py-2.5 text-sm font-semibold">
              <KeyRound className="h-4 w-4" aria-hidden />修改密码
            </button>
            <button type="button" disabled={logout.isPending} onClick={() => logout.mutate()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface2)] px-4 py-2.5 text-sm font-semibold disabled:opacity-60">
              <LogOut className="h-4 w-4" aria-hidden />退出邮箱登录
            </button>
          </div>
          {showChange && (
            <div className="mt-3 space-y-3">
              {passwordField("email-current-password", "当前密码", currentPassword, setCurrentPassword, "current-password", "输入当前密码")}
              {passwordField("email-new-password", "新密码（至少 8 位）", newPassword, setNewPassword, "new-password", "输入新密码")}
              <button type="button" disabled={change.isPending}
                onClick={() => {
                  if (newPassword.length < 8) { setError("新密码至少需要 8 位。"); return; }
                  setError(""); change.mutate();
                }}
                className="w-full rounded-full bg-[var(--accent)] py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-60">
                {change.isPending ? <Spinner label="修改中…" /> : "确认修改密码"}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-3">
          <p className="text-sm leading-relaxed text-[var(--dim)]">用邮箱登录或注册，换设备也能回到同一份数据。</p>
          <div className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface2)] p-1" role="tablist" aria-label="邮箱登录或注册">
            {(["login", "register"] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m}
                onClick={() => { setMode(m); setError(""); }}
                className={`rounded-full py-2 text-sm font-semibold ${mode === m ? "bg-[var(--surface)]" : "text-[var(--dim)]"}`}>
                {m === "login" ? "登录" : "注册"}
              </button>
            ))}
          </div>
          <div className="mt-3 space-y-3">
            {mode === "register" && (
              <div>
                <label htmlFor="email-name" className="text-sm font-medium">昵称（可选）</label>
                <input id="email-name" {...FIELDS.emailRegister.name} value={name}
                  onChange={(e) => setName(e.target.value)} placeholder="不填则用邮箱前缀"
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
              </div>
            )}
            <div>
              <label htmlFor="email-address" className="text-sm font-medium">邮箱</label>
              <input id="email-address" {...FIELDS.emailLogin.email} type="email" autoComplete="email"
                value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
            </div>
            {passwordField("email-password", mode === "register" ? "密码（至少 8 位）" : "密码",
              password, setPassword, mode === "register" ? "new-password" : "current-password",
              mode === "register" ? "设置一个至少 8 位的密码" : "输入密码")}
          </div>
          <button type="button" disabled={submit.isPending}
            onClick={() => {
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) { setError("邮箱格式不正确，请检查后重试。"); return; }
              if (mode === "register" && password.length < 8) { setError("密码至少需要 8 位。"); return; }
              if (!password) { setError("请输入密码。"); return; }
              setError(""); submit.mutate();
            }}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
            {submit.isPending
              ? <Spinner label={mode === "register" ? "注册中…" : "登录中…"} />
              : (mode === "register" ? "用邮箱注册" : "用邮箱登录")}
          </button>
          <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
            暂不支持邮箱验证和找回密码（本站尚无发信服务），请确认邮箱填写无误并妥善保存密码，忘记密码将无法找回账号。
          </p>
        </div>
      )}
      {error && <div className="mt-3"><ErrorNote text={error} /></div>}
    </>);
  if (embedded) return <div aria-label="邮箱登录">{content}</div>;
  return (
    <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="邮箱登录">
      <h2 className="font-serif-cn flex items-center gap-2 text-lg font-bold">
        <Mail className="h-5 w-5 text-[var(--teal)]" aria-hidden />邮箱登录
      </h2>
      {content}
    </section>
  );
}

/* ---- Google Sign-In UI ---- */

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (opts: {
            client_id: string; nonce: string; auto_select?: boolean;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          prompt: () => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

function loadGisScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) { resolve(); return; }
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Google 登录脚本加载失败，请检查网络后重试。")));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Google 登录脚本加载失败（当前环境可能拦截外部脚本）。可继续使用 PIN 档案。"));
    document.head.appendChild(script);
  });
}

function GoogleSection({ account, active, onDone, embedded = false }: {
  account: Account; active: Profile | null; onDone: (msg: string) => void; embedded?: boolean;
}) {
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mergeId, setMergeId] = useState<string>("");
  const [mergePin, setMergePin] = useState("");
  const [sandboxBlocked] = useState(googleLoginBlocked);
  const mergeCandidates = account.profiles.filter((p) => !p.googleEmail);

  const logout = useMutation({
    mutationFn: () => api.googleLogout({ token: safeStorage.get("googleSessionToken") ?? "" }),
    onSuccess: () => {
      safeStorage.remove("googleSessionToken");
      try { window.google?.accounts.id.disableAutoSelect(); } catch { /* GIS may be unavailable in the sandbox */ }
      qc.invalidateQueries();
      onDone("已退出 Google 登录并锁定档案，数据仍保存在档案中。");
    },
    onError: (e) => setError(errMsg(e)),
  });
  const unlink = useMutation({
    mutationFn: () => api.unlinkGoogle({}),
    onSuccess: () => {
      safeStorage.remove("googleSessionToken");
      qc.invalidateQueries();
      onDone("已解除 Google 绑定。档案与数据保留，可继续用 PIN 档案使用。");
    },
    onError: (e) => setError(errMsg(e)),
  });

  const startGoogle = async () => {
    setError("");
    if (sandboxBlocked) {
      // Never load the GIS script here: it reads document.cookie and throws
      // "The document is sandboxed and lacks the 'allow-same-origin' flag".
      setError(GOOGLE_SANDBOX_NOTE);
      return;
    }
    setBusy(true);
    try {
      const { clientId, nonce } = await api.beginGoogleLogin({});
      await loadGisScript();
      if (!window.google) throw new Error("Google 登录脚本未能加载。可继续使用 PIN 档案。");
      window.google.accounts.id.initialize({
        client_id: clientId, nonce, auto_select: false,
        callback: (resp) => {
          void (async () => {
            try {
              if (!resp.credential) throw new Error("未收到 Google 登录凭证，请重试。");
              const r = await api.googleLogin({
                credential: resp.credential, nonce,
                mergeProfileId: mergeId ? Number(mergeId) : null, mergePin,
              });
              safeStorage.set("googleSessionToken", r.sessionToken);
              qc.invalidateQueries();
              onDone(r.created
                ? `已用 Google 创建学习者档案「${r.profile.name}」${r.merged ? "，并合并了所选档案的数据" : ""}。`
                : `已回到 Google 档案「${r.profile.name}」${r.merged ? "，并合并了所选档案的数据" : ""}。`);
            } catch (e) {
              setError(googleErrMsg(e));
            } finally {
              setBusy(false);
            }
          })();
        },
      });
      window.google.accounts.id.prompt();
      // If the prompt is suppressed, the busy state clears after a while.
      setTimeout(() => setBusy(false), 20000);
    } catch (e) {
      setError(googleErrMsg(e));
      setBusy(false);
    }
  };

  const content = (<>
      {active?.googleEmail ? (
        <div className="mt-3">
          <div className="flex items-center gap-3">
            <Avatar profile={active} size={44} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{active.googleName ?? active.name}</p>
              <p className="truncate text-sm text-[var(--dim)]">已连接 Google：{active.googleEmail}</p>
            </div>
          </div>
          <p className="mt-2 text-sm text-[var(--dim)]">
            同一 Google 账号再次登录会回到这份档案与数据。平台不收集、不保存你的 Google 密码。
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy || !account.google.configured || sandboxBlocked} onClick={() => void startGoogle()}
              className="rounded-full bg-[var(--surface2)] px-4 py-2.5 text-sm font-semibold disabled:opacity-60">
              切换 Google 账号
            </button>
            <button type="button" disabled={logout.isPending} onClick={() => logout.mutate()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface2)] px-4 py-2.5 text-sm font-semibold disabled:opacity-60">
              <LogOut className="h-4 w-4" aria-hidden />退出 Google 登录
            </button>
            <button type="button" disabled={unlink.isPending} onClick={() => unlink.mutate()}
              className="rounded-full bg-[var(--coral-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--coral)] disabled:opacity-60">
              解除绑定
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <p className="text-sm leading-relaxed text-[var(--dim)]">首次登录自动创建档案；不收集 Google 密码。</p>
          {mergeCandidates.length > 0 && account.google.configured && !sandboxBlocked && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor="google-merge" className="text-sm font-medium">登录时合并现有档案（可选）</label>
                <select id="google-merge" value={mergeId} onChange={(e) => setMergeId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
                  <option value="">不合并</option>
                  {mergeCandidates.map((p) => <option key={p.id} value={p.id}>合并「{p.name}」的数据</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="google-merge-pin" className="text-sm font-medium">被合并档案的 PIN（如有）</label>
                <input id="google-merge-pin" {...FIELDS.googleLogin.mergePin} type="password" inputMode="numeric" autoComplete="off"
                  value={mergePin} onChange={(e) => setMergePin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
              </div>
            </div>
          )}
          <button type="button" disabled={busy || !account.google.configured || sandboxBlocked}
            onClick={() => void startGoogle()}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] py-3 font-semibold disabled:opacity-70">
            <svg aria-hidden width="20" height="20" viewBox="0 0 48 48">
              <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/>
              <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
              <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/>
            </svg>
            {!account.google.configured
              ? "等待配置 Google 登录"
              : sandboxBlocked
                ? "Google 登录在此页面不可用"
                : (busy ? "等待 Google 登录…" : "使用 Google 登录")}
          </button>
          {!account.google.configured && (
            <p className="mt-2 text-sm text-[var(--amber)]">
              本站还没有配置 Google OAuth（环境变量 GOOGLE_CLIENT_ID），因此按钮不可用，也不会假装登录成功；PIN 学习者档案可正常使用。
            </p>
          )}
          {account.google.configured && sandboxBlocked && (
            <p className="mt-2 text-sm leading-relaxed text-[var(--amber)]" role="status">
              {GOOGLE_SANDBOX_NOTE}
            </p>
          )}
        </div>
      )}
      {error && <div className="mt-3"><ErrorNote text={error} /></div>}

    </>);
  if (embedded) return <div aria-label="Google 登录">{content}</div>;
  return (
    <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="Google 登录">
      <h2 className="font-serif-cn flex items-center gap-2 text-lg font-bold">
        <ShieldCheck className="h-5 w-5 text-[var(--teal)]" aria-hidden />Google 登录
      </h2>
      {content}
    </section>
  );
}

function AuthCard({ account, active, onDone }: {
  account: Account; active: Profile | null; onDone: (msg: string) => void;
}) {
  const loggedIn = !!(active?.email || active?.googleEmail);
  return (
    <section id="auth-card" className="scroll-mt-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-5" aria-label="登录或注册">
      <h2 className="font-serif-cn text-lg font-bold">{loggedIn ? "账号登录" : "登录 / 注册"}</h2>
      <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
        {loggedIn
          ? "登录后档案与数据跟随账号，换设备登录同一账号即可回到同一份数据。"
          : "游客可先体验；登录后保存数据，换设备也能继续。"}
      </p>
      <p className="mt-2 rounded-lg bg-[var(--surface2)] px-3 py-2 text-xs leading-relaxed text-[var(--dim)]" role="status">
        {active
          ? `当前档案「${active.name}」已绑定本浏览器${active.googleEmail ? ` · Google ${active.googleEmail}` : ""}${active.email ? ` · 邮箱 ${active.email}` : ""}。`
          : account.profiles.length > 0
            ? "当前为游客模式，但本浏览器已有档案记录；重新登录一次即可把档案绑定回当前浏览器。"
            : "当前为游客模式，尚未绑定档案；登录后自动绑定。"}
      </p>
      <div className="mt-4">
        <GoogleSection account={account} active={active} onDone={onDone} embedded />
      </div>
      <div className="my-5 flex items-center gap-3" aria-hidden>
        <span className="h-px flex-1 bg-[var(--border)]" />
        <span className="text-xs font-semibold text-[var(--dim)]">或</span>
        <span className="h-px flex-1 bg-[var(--border)]" />
      </div>
      <EmailSection active={active} onDone={onDone} embedded />
    </section>
  );
}

/* ---- Account page ---- */


const FEEDBACK_TYPE_LABEL: Record<string, string> = { bug: "问题 / Bug", suggestion: "功能建议", other: "其他" };
const FEEDBACK_STATUS_LABEL: Record<string, string> = { unread: "未读", read: "已读", done: "已处理" };

function FeedbackDialog({ page, onClose }: { page: string; onClose: () => void }) {
  const [type, setType] = useState<"bug" | "suggestion" | "other">("bug");
  const [content, setContent] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const submit = useMutation({
    mutationFn: () => api.submitFeedback({ type, content: content.trim(), email: email.trim(), page }),
    onSuccess: () => setSent(true),
    onError: (e) => setError(errMsg(e)),
  });
  return (
    <div className="anim-fade fixed inset-0 z-40 flex items-end justify-center bg-black/45 sm:items-center sm:p-4"
      role="dialog" aria-modal="true" aria-label="反馈问题" onClick={onClose}>
      <div className="anim-sheet max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif-cn text-xl font-bold">反馈问题</h2>
            <p className="mt-1 text-sm text-[var(--dim)]">哪里不好用、想要什么功能，都可以告诉站长。</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭反馈" className="rounded-full bg-[var(--surface2)] p-2">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        {sent ? (
          <div className="py-8 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-[var(--teal)]" aria-hidden />
            <p className="mt-3 font-bold">反馈已提交，谢谢你！</p>
            <p className="mt-1 text-sm text-[var(--dim)]">站长会在后台看到你的反馈。</p>
            <button type="button" onClick={onClose}
              className="mt-5 rounded-full bg-[var(--accent)] px-6 py-2.5 font-semibold text-[var(--on-accent)]">完成</button>
          </div>
        ) : (
          <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); setError(""); submit.mutate(); }}>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="反馈类型">
              {(["bug", "suggestion", "other"] as const).map((t) => (
                <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}
                  className={`rounded-full px-3 py-2 text-sm ${type === t ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                  {FEEDBACK_TYPE_LABEL[t]}
                </button>
              ))}
            </div>
            <div>
              <label htmlFor="feedback-content" className="text-sm font-semibold">具体说说</label>
              <textarea id="feedback-content" value={content} onChange={(e) => setContent(e.target.value)}
                rows={5} maxLength={2000} required
                placeholder="例如：在听力页点播放没声音；或者希望增加错题导出功能…"
                className="mt-1.5 w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] p-3" />
            </div>
            <div>
              <label htmlFor="feedback-email" className="text-sm font-semibold">联系邮箱（可选）</label>
              <input id="feedback-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="想收到回复的话留个邮箱"
                className="mt-1.5 w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] p-3" />
            </div>
            {error && <ErrorNote text={error} />}
            <button type="submit" disabled={submit.isPending || content.trim().length < 2}
              className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-50">
              {submit.isPending ? <Spinner label="提交中…" /> : "提交反馈"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

function FeedbackAdminSection({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const overview = useQuery({
    queryKey: ["adminOverview"], queryFn: () => api.getAdminOverview({}), enabled: isAdmin,
  });
  const list = useQuery({
    queryKey: ["feedback"], queryFn: () => api.listFeedback({ limit: 100 }), enabled: isAdmin,
  });
  const setStatus = useMutation({
    mutationFn: (args: { id: number; status: "unread" | "read" | "done" }) => api.updateFeedbackStatus(args),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["feedback"] }),
  });
  if (!isAdmin) return null;
  const items = list.data?.items ?? [];
  return (
    <section id="admin-section" className="scroll-mt-4 rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="管理员专区">
      <h2 className="font-serif-cn text-lg font-bold">管理员专区</h2>
      <p className="mt-1 text-xs text-[var(--dim)]">管理员身份由服务端按登录邮箱校验（ADMIN_EMAILS），用管理员邮箱登录即生效。</p>
      {overview.data && (
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            ["档案数", overview.data.profileCount], ["资料数", overview.data.materialCount],
            ["题集数", overview.data.questionSetCount], ["反馈总数", overview.data.feedbackTotal],
            ["反馈未读", overview.data.feedbackUnread], ["今日 AI 调用", overview.data.aiCallsToday],
          ].map(([label, value]) => (
            <div key={label as string} className="rounded-lg bg-[var(--surface2)] p-2.5">
              <dd className="text-lg font-bold">{value}</dd>
              <dt className="text-xs text-[var(--dim)]">{label}</dt>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-5 flex items-center gap-2">
        <h3 className="font-serif-cn text-base font-bold">用户反馈</h3>
        {(list.data?.unreadCount ?? 0) > 0 && (
          <span className="rounded-full bg-[var(--coral)] px-2 py-0.5 text-xs font-bold text-white">
            {list.data!.unreadCount} 条未读
          </span>
        )}
      </div>
      {list.isPending && <p className="mt-3 text-sm text-[var(--dim)]"><Spinner label="加载反馈…" /></p>}
      {list.error && <div className="mt-3"><ErrorNote text={errMsg(list.error)} /></div>}
      {list.data && items.length === 0 && (
        <p className="mt-3 text-sm text-[var(--dim)]">还没有用户反馈。别人点右下角「反馈」提交后会出现在这里。</p>
      )}
      <ul className="mt-3 space-y-3">
        {items.map((f) => (
          <li key={f.id} className={`rounded-[var(--radius)] border border-[var(--border)] p-3.5 ${f.status === "unread" ? "bg-[var(--amber-bg)]/40" : ""}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--dim)]">
              <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 font-semibold text-[var(--text)]">{FEEDBACK_TYPE_LABEL[f.type] ?? f.type}</span>
              <span>{new Date(f.createdAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
              {f.page && <span>页面：{f.page}</span>}
              {f.email && <span className="break-all">{f.email}</span>}
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{f.content}</p>
            <div className="mt-2.5 flex gap-1.5" role="group" aria-label="反馈状态">
              {(["unread", "read", "done"] as const).map((st) => (
                <button key={st} type="button" aria-pressed={f.status === st}
                  disabled={setStatus.isPending}
                  onClick={() => setStatus.mutate({ id: f.id, status: st })}
                  className={`rounded-full px-3 py-1 text-xs ${f.status === st ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                  {FEEDBACK_STATUS_LABEL[st]}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AccountView({ go }: { go: (v: View) => void }) {
  const qc = useQueryClient();
  const account = useQuery({ queryKey: ["account"], queryFn: () => api.getAccount({}) });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const done = (msg: string) => { setNotice(msg); setError(""); };
  const fail = (e: unknown) => { setError(errMsg(e)); setNotice(""); };

  if (account.isPending) return <p className="py-16 text-center text-[var(--dim)]"><Spinner label="加载账号…" /></p>;
  if (account.error || !account.data) {
    return (
      <div className="py-16 text-center">
        <p className="text-[var(--coral)]">{account.error ? errMsg(account.error) : "加载失败"}</p>
        <button type="button" onClick={() => account.refetch()} className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 font-medium text-[var(--on-accent)]">重试</button>
      </div>
    );
  }
  const data = account.data;
  const active = data.profiles.find((p) => p.id === data.activeProfileId) ?? null;

  return (
    <div className="pt-6">
      <h1 className="font-serif-cn text-3xl font-bold">我的</h1>
      <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
        {`这里是「学习者档案 + PIN」，绑定当前浏览器（${data.viewerKind === "owner" ? "站长" : "本浏览器访客"}）；用邮箱或 Google 登录后，档案与数据会跟随你的账号，换设备登录同一账号即可回到同一份数据。`}
      </p>
      {notice && <p className="mt-3 rounded-lg bg-[var(--teal-bg)] px-3 py-2 text-sm text-[var(--teal)]" role="status">{notice}</p>}
      {error && <div className="mt-3"><ErrorNote text={error} /></div>}

      <div className="mt-5 space-y-5">
        <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="当前学习者">
          {active ? (
            <div className="flex items-center gap-3">
              <Avatar profile={active} size={52} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-bold">{active.name}</p>
                <p className="truncate text-sm text-[var(--dim)]">{profileSubtitle(active)}</p>
              </div>
              <LockButton onDone={done} onFail={fail} />
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-3">
                <Avatar profile={null} size={52} />
                <div>
                  <p className="text-lg font-bold">游客模式</p>
                  <p className="text-sm text-[var(--dim)]">可以浏览与体验出题、导师提问；保存数据前需要创建或选择学习者档案。</p>
                </div>
              </div>
            </div>
          )}
        </section>

        <AuthCard account={data} active={active} onDone={done} />

        <FeedbackAdminSection isAdmin={!!data.isAdmin} />


        <ProfileList account={data} active={active} go={go} onDone={done} onFail={fail} />
        {active && <EditProfileForm key={active.id} profile={active} onDone={done} onFail={fail} />}
        <CreateProfileForm onDone={done} onFail={fail} go={go} />
        <ShareCenter active={active} go={go} onDone={done} onFail={fail} />
        <GroupSection active={active} go={go} onDone={done} onFail={fail} />
        {active && <DataSection profile={active} onDone={done} onFail={fail} />}

        <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5 text-sm leading-relaxed" aria-label="隐私说明">
          <h2 className="font-serif-cn text-lg font-bold">隐私与分享原则</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[var(--dim)]">
            <li>所有内容默认私有；只有你主动生成分享码或分享到小组后，别人才能看到。</li>
            <li>口语录音不提供分享；完整作文、批改、错题概况、进度与听力稿都需要单独勾选，默认不包含。</li>
            <li>分享码为随机生成、服务端只保存其哈希；撤销或过期后立即失效。</li>
            <li>小组排行榜默认关闭，且只有成员本人开启「允许小组排行榜」后才显示其统计。</li>
            <li>PIN 与邮箱密码都只以加盐哈希保存在服务端。忘记 PIN 时：如果该档案已绑定 Google，可用 Google 登录进入后重设 PIN。邮箱账号暂不支持找回密码（本站尚无发信服务），请妥善保存密码。平台不会提供绕过 PIN 或密码的入口。</li>
          </ul>
        </section>
      </div>
      <span className="hidden">{qc ? "" : ""}</span>
    </div>
  );
}

function LockButton({ onDone, onFail }: { onDone: (m: string) => void; onFail: (e: unknown) => void }) {
  const qc = useQueryClient();
  const lock = useMutation({
    mutationFn: () => api.lockProfile({}),
    onSuccess: () => {
      safeStorage.remove("emailSessionToken");
      safeStorage.remove("googleSessionToken");
      qc.invalidateQueries();
      onDone("已锁定档案，进入游客模式。切换回档案时如设了 PIN 或邮箱密码需重新输入。");
    },
    onError: onFail,
  });
  return (
    <button type="button" disabled={lock.isPending} onClick={() => lock.mutate()}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--surface2)] px-4 py-2.5 text-sm font-semibold disabled:opacity-60">
      <Lock className="h-4 w-4" aria-hidden />锁定 / 退出
    </button>
  );
}

function ProfileList({ account, active, go, onDone, onFail }: {
  account: Account; active: Profile | null; go: (v: View) => void;
  onDone: (m: string) => void; onFail: (e: unknown) => void;
}) {
  const qc = useQueryClient();
  const [pins, setPins] = useState<Record<number, string>>({});
  const [passwords, setPasswords] = useState<Record<number, string>>({});
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [confirmNames, setConfirmNames] = useState<Record<number, string>>({});

  const switchTo = useMutation({
    mutationFn: (p: Profile) => api.switchProfile({ id: p.id, pin: pins[p.id] ?? "", password: passwords[p.id] ?? "" }),
    onSuccess: (r) => {
      qc.invalidateQueries();
      onDone(`已切换到档案「${r.profile.name}」，所有页面显示该档案的数据。`);
      go({ name: "home" });
    },
    onError: onFail,
  });
  const merge = useMutation({
    mutationFn: (p: Profile) => api.mergeProfile({ sourceId: p.id, pin: pins[p.id] ?? "", password: passwords[p.id] ?? "" }),
    onSuccess: (r) => { qc.invalidateQueries(); onDone(r.message); },
    onError: onFail,
  });
  const del = useMutation({
    mutationFn: (p: Profile) => api.deleteProfile({
      id: p.id, confirmName: confirmNames[p.id] ?? "", pin: pins[p.id] ?? "", password: passwords[p.id] ?? "",
    }),
    onSuccess: () => { qc.invalidateQueries(); setConfirmDelete(null); onDone("档案及其全部数据已删除。"); },
    onError: onFail,
  });

  return (
    <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="学习者档案列表">
      <h2 className="font-serif-cn text-lg font-bold">学习者档案</h2>
      <p className="mt-1 text-sm text-[var(--dim)]">每个档案的资料、卡片、题集、错题、听口、写作、导师对话与进度完全隔离。</p>
      {account.profiles.length === 0 && (
        <p className="mt-3 text-sm text-[var(--dim)]">还没有档案。在下方创建第一个档案后即可保存学习数据。</p>
      )}
      <ul className="mt-3 space-y-3">
        {account.profiles.map((p) => {
          const isActive = p.id === active?.id;
          return (
            <li key={p.id} className={`rounded-[var(--radius)] p-4 ${isActive ? "bg-[var(--teal-bg)]" : "bg-[var(--surface2)]"}`}>
              <div className="flex items-center gap-3">
                <Avatar profile={p} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">
                    {p.name}
                    {isActive && <span className="ml-2 rounded-full bg-[var(--teal)] px-2 py-0.5 text-xs font-semibold text-[var(--on-accent)]">当前档案</span>}
                    {p.isDefault && <span className="ml-2 text-xs text-[var(--dim)]">默认档案</span>}
                  </p>
                  <p className="truncate text-sm text-[var(--dim)]">{profileSubtitle(p, "PIN 保护")}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {p.hasPassword && !isActive && (
                  <>
                    <label htmlFor={`pw-${p.id}`} className="sr-only">{p.name} 的邮箱账号密码</label>
                    <input id={`pw-${p.id}`} type="password" autoComplete="current-password"
                      placeholder="输入邮箱账号密码" value={passwords[p.id] ?? ""}
                      onChange={(e) => setPasswords((v) => ({ ...v, [p.id]: e.target.value }))}
                      className="w-44 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2" />
                  </>
                )}
                {p.hasPin && (
                  <>
                    <label htmlFor={`pin-${p.id}`} className="sr-only">{p.name} 的 PIN</label>
                    <input id={`pin-${p.id}`} {...FIELDS.switchProfile.pin} type="password" inputMode="numeric" autoComplete="off"
                      placeholder="输入 PIN" value={pins[p.id] ?? ""}
                      onChange={(e) => setPins((v) => ({ ...v, [p.id]: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
                      className="w-28 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2" />
                  </>
                )}
                {!isActive && (
                  <button type="button" disabled={switchTo.isPending} onClick={() => switchTo.mutate(p)}
                    className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-60">
                    切换到此档案
                  </button>
                )}
                {active && !isActive && (
                  <button type="button" disabled={merge.isPending} onClick={() => merge.mutate(p)}
                    className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-semibold disabled:opacity-60">
                    合并到当前档案
                  </button>
                )}
                <button type="button" onClick={() => setConfirmDelete(confirmDelete === p.id ? null : p.id)}
                  aria-expanded={confirmDelete === p.id}
                  className="rounded-full bg-[var(--coral-bg)] px-4 py-2 text-sm font-semibold text-[var(--coral)]">
                  删除档案
                </button>
              </div>
              {confirmDelete === p.id && (
                <div className="mt-3 rounded-lg bg-[var(--coral-bg)] p-3" role="alertdialog" aria-label={`确认删除档案 ${p.name}`}>
                  <p className="text-sm text-[var(--coral)]">
                    将永久删除「{p.name}」及全部数据（资料、卡片、题集、答题、听力、口语录音、写作、导师对话、分享），不可恢复。
                    请输入档案昵称确认{p.hasPin ? "，并在上方输入 PIN" : ""}{p.hasPassword ? "，并在上方输入邮箱账号密码" : ""}。
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <label htmlFor={`del-name-${p.id}`} className="sr-only">输入档案昵称确认删除</label>
                    <input id={`del-name-${p.id}`} {...FIELDS.deleteProfile.confirmName} value={confirmNames[p.id] ?? ""}
                      onChange={(e) => setConfirmNames((v) => ({ ...v, [p.id]: e.target.value }))}
                      placeholder={p.name}
                      className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2" />
                    <button type="button" disabled={del.isPending} onClick={() => del.mutate(p)}
                      className="rounded-full bg-[var(--coral)] px-4 py-2 font-semibold text-white disabled:opacity-60">
                      {del.isPending ? "删除中…" : "确认删除全部数据"}
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(null)}
                      className="rounded-full bg-[var(--surface)] px-4 py-2 font-medium">取消</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ProfileFields({ idPrefix, name, setName, color, setColor, category, setCategory, targetScore, setTargetScore, examDate, setExamDate, language, setLanguage, hideCategory = false }: {
  idPrefix: string;
  name: string; setName: (v: string) => void;
  color: string; setColor: (v: string) => void;
  category: CategoryKey; setCategory: (v: CategoryKey) => void;
  targetScore: string; setTargetScore: (v: string) => void;
  examDate: string; setExamDate: (v: string) => void;
  language: "zh-CN" | "en"; setLanguage: (v: "zh-CN" | "en") => void;
  hideCategory?: boolean;
}) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${idPrefix}-name`} className="text-sm font-medium">昵称</label>
          <input id={`${idPrefix}-name`} {...FIELDS.createProfile.name} value={name}
            onChange={(e) => setName(e.target.value)} placeholder="例如：Jeff"
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
        </div>
        <div>
          <span className="text-sm font-medium" id={`${idPrefix}-color-label`}>头像颜色</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-labelledby={`${idPrefix}-color-label`}>
            {PROFILE_COLORS.map((c) => (
              <button key={c} type="button" aria-label={`头像颜色 ${c}`} aria-pressed={color.toLowerCase() === c}
                onClick={() => setColor(c)}
                className={`h-9 w-9 rounded-full ${color.toLowerCase() === c ? "ring-2 ring-[var(--text)] ring-offset-2 ring-offset-[var(--surface)]" : ""}`}
                style={{ backgroundColor: c }} />
            ))}
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--dim)]">
              自定义颜色
              <input type="color" aria-label="自定义头像颜色" value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : "#111111"}
                onChange={(e) => setColor(e.target.value)}
                className="h-9 w-11 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5" />
            </label>
            <span aria-hidden className="inline-flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white"
              style={{ backgroundColor: color }}>
              {(name.trim()[0] ?? "A").toUpperCase()}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--dim)]">点色板或自定义取色，头像首字母底色会随之变化，保存后生效。</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {!hideCategory && (
        <div>
          <label htmlFor={`${idPrefix}-category`} className="text-sm font-medium">主要考试类别</label>
          <select id={`${idPrefix}-category`} value={category} onChange={(e) => setCategory(e.target.value as CategoryKey)}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
            {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </div>
        )}
        <div>
          <label htmlFor={`${idPrefix}-target`} className="text-sm font-medium">目标分数（可选）</label>
          <input id={`${idPrefix}-target`} {...FIELDS.createProfile.targetScore} value={targetScore}
            onChange={(e) => setTargetScore(e.target.value)} placeholder={categoryOf(category).targetHint}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-date`} className="text-sm font-medium">考试日期（可选）</label>
          <input id={`${idPrefix}-date`} type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-lang`} className="text-sm font-medium">界面语言偏好</label>
          <select id={`${idPrefix}-lang`} value={language} onChange={(e) => setLanguage(e.target.value as "zh-CN" | "en")}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
            <option value="zh-CN">简体中文</option>
            <option value="en">English（偏好已保存，界面逐步本地化）</option>
          </select>
        </div>
      </div>
    </div>
  );
}

function CreateProfileForm({ onDone, onFail, go }: {
  onDone: (m: string) => void; onFail: (e: unknown) => void; go: (v: View) => void;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState(PROFILE_COLORS[1] ?? "#111111");
  const [category, setCategory] = useState<CategoryKey>("school");
  const [targetScore, setTargetScore] = useState("");
  const [examDate, setExamDate] = useState("");
  const [language, setLanguage] = useState<"zh-CN" | "en">("zh-CN");
  const [pin, setPin] = useState("");
  const [localError, setLocalError] = useState("");
  const create = useMutation({
    mutationFn: () => api.createProfile({
      name: name.trim(), color, category, targetScore: targetScore.trim(),
      examDate: examDate || null, language, pin: pin || null,
    }),
    onSuccess: (r) => {
      qc.invalidateQueries();
      setOpen(false); setName(""); setPin("");
      onDone(`已创建并切换到档案「${r.profile.name}」。`);
      go({ name: "home" });
    },
    onError: onFail,
  });
  return (
    <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="创建学习者档案">
      <div className="flex items-center justify-between">
        <h2 className="font-serif-cn text-lg font-bold">创建新档案</h2>
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]">
          <Plus className="h-4 w-4" aria-hidden />{open ? "收起" : "新建档案"}
        </button>
      </div>
      {open && (
        <div className="mt-4 space-y-3">
          <ProfileFields idPrefix="new-profile" name={name} setName={setName} color={color} setColor={setColor}
            category={category} setCategory={setCategory} targetScore={targetScore} setTargetScore={setTargetScore}
            examDate={examDate} setExamDate={setExamDate} language={language} setLanguage={setLanguage} />
          <div>
            <label htmlFor="new-profile-pin" className="text-sm font-medium">PIN 保护（可选，4-6 位数字）</label>
            <input id="new-profile-pin" {...FIELDS.createProfile.pin} type="password" inputMode="numeric" autoComplete="new-password"
              value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="不填则切换时无需 PIN"
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
            <p className="mt-1 text-xs text-[var(--dim)]">PIN 在服务端加盐哈希保存。忘记 PIN 且未绑定 Google 时，平台内无法找回，请妥善保管。</p>
          </div>
          {localError && <ErrorNote text={localError} />}
          <button type="button" disabled={create.isPending}
            onClick={() => {
              if (!name.trim()) { setLocalError("请填写昵称。"); return; }
              if (pin && !/^\d{4,6}$/.test(pin)) { setLocalError("PIN 须为 4-6 位数字。"); return; }
              setLocalError("");
              create.mutate();
            }}
            className="w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
            {create.isPending ? <Spinner label="创建中…" /> : "创建并切换到新档案"}
          </button>
        </div>
      )}
    </section>
  );
}

function EditProfileForm({ profile, onDone, onFail }: {
  profile: Profile; onDone: (m: string) => void; onFail: (e: unknown) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(profile.name);
  const [color, setColor] = useState(profile.color);
  const [category, setCategory] = useState<CategoryKey>((profile.category as CategoryKey) ?? "school");
  const [targetScore, setTargetScore] = useState(profile.targetScore);
  const [examDate, setExamDate] = useState(profile.examDate ?? "");
  const [language, setLanguage] = useState<"zh-CN" | "en">(profile.language === "en" ? "en" : "zh-CN");
  const [defaultPerm, setDefaultPerm] = useState<"view" | "copy" | "practice">(
    (profile.privacy.defaultSharePermission as "view" | "copy" | "practice") ?? "view");
  const [showProgress, setShowProgress] = useState(profile.privacy.showProgressInGroups);
  const [allowLeaderboard, setAllowLeaderboard] = useState(profile.privacy.allowGroupLeaderboard);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [localError, setLocalError] = useState("");

  const save = useMutation({
    mutationFn: () => api.updateProfile({
      id: profile.id, name: name.trim(), color, category, targetScore: targetScore.trim(),
      examDate: examDate || null, language,
      privacy: {
        defaultSharePermission: defaultPerm, showProgressInGroups: showProgress,
        allowGroupLeaderboard: allowLeaderboard,
      },
    }),
    onSuccess: () => { qc.invalidateQueries(); onDone("档案资料已保存。"); },
    onError: onFail,
  });
  const setPin = useMutation({
    mutationFn: (remove: boolean) => api.setProfilePin({
      currentPin, newPin: remove ? null : newPin,
    }),
    onSuccess: (r) => {
      qc.invalidateQueries();
      setCurrentPin(""); setNewPin("");
      onDone(r.hasPin ? "PIN 已设置，切换到此档案时需要输入 PIN。" : "PIN 已移除。");
    },
    onError: onFail,
  });

  return (
    <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="编辑当前档案">
      <h2 className="font-serif-cn text-lg font-bold">编辑当前档案</h2>
      <div className="mt-4">
        <ProfileFields idPrefix="edit-profile" name={name} setName={setName} color={color} setColor={setColor}
          category={category} setCategory={setCategory} targetScore={targetScore} setTargetScore={setTargetScore}
          examDate={examDate} setExamDate={setExamDate} language={language} setLanguage={setLanguage} hideCategory />
      </div>
      <fieldset className="mt-4">
        <legend className="text-sm font-semibold">隐私偏好</legend>
        <div className="mt-2 space-y-2">
          <div>
            <label htmlFor="privacy-default-perm" className="text-sm">分享时默认权限</label>
            <select id="privacy-default-perm" value={defaultPerm}
              onChange={(e) => setDefaultPerm(e.target.value as "view" | "copy" | "practice")}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
              <option value="view">仅查看（最私密）</option>
              <option value="copy">查看并复制到我的档案</option>
              <option value="practice">一起练习</option>
            </select>
          </div>
          <label className="flex items-start gap-2 rounded-lg bg-[var(--surface2)] px-3 py-2.5 text-sm">
            <input type="checkbox" className="mt-0.5" checked={showProgress}
              onChange={(e) => setShowProgress(e.target.checked)} />
            允许把进度报告分享到小组（仍需每次主动分享）
          </label>
          <label className="flex items-start gap-2 rounded-lg bg-[var(--surface2)] px-3 py-2.5 text-sm">
            <input type="checkbox" className="mt-0.5" checked={allowLeaderboard}
              onChange={(e) => setAllowLeaderboard(e.target.checked)} />
            允许小组排行榜显示我的正确率与掌握卡片数（默认关闭）
          </label>
        </div>
      </fieldset>
      {localError && <div className="mt-3"><ErrorNote text={localError} /></div>}
      <button type="button" disabled={save.isPending}
        onClick={() => {
          if (!name.trim()) { setLocalError("请填写昵称。"); return; }
          setLocalError("");
          save.mutate();
        }}
        className="mt-4 w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-60">
        {save.isPending ? <Spinner label="保存中…" /> : "保存档案资料"}
      </button>

      <div className="mt-5 rounded-[var(--radius)] bg-[var(--surface2)] p-4">
        <h3 className="flex items-center gap-1.5 font-bold">
          <KeyRound className="h-4 w-4 text-[var(--teal)]" aria-hidden />PIN 保护{profile.hasPin ? "（已设置）" : "（未设置）"}
        </h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {profile.hasPin && (
            <div>
              <label htmlFor="pin-current" className="text-sm">当前 PIN</label>
              <input id="pin-current" {...FIELDS.setProfilePin.currentPin} type="password" inputMode="numeric" autoComplete="off" value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
            </div>
          )}
          <div>
            <label htmlFor="pin-new" className="text-sm">新 PIN（4-6 位数字）</label>
            <input id="pin-new" {...FIELDS.setProfilePin.newPin} type="password" inputMode="numeric" autoComplete="new-password" value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={setPin.isPending}
            onClick={() => {
              if (!/^\d{4,6}$/.test(newPin)) { setLocalError("新 PIN 须为 4-6 位数字。"); return; }
              setLocalError("");
              setPin.mutate(false);
            }}
            className="rounded-full bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-60">
            {profile.hasPin ? "修改 PIN" : "设置 PIN"}
          </button>
          {profile.hasPin && (
            <button type="button" disabled={setPin.isPending} onClick={() => setPin.mutate(true)}
              className="rounded-full bg-[var(--surface)] px-4 py-2.5 text-sm font-semibold disabled:opacity-60">
              移除 PIN
            </button>
          )}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
          PIN 在服务端加盐哈希保存，连续输错 5 次锁定 5 分钟。忘记 PIN 时本站没有邮箱找回通道；
          已绑定 Google 的档案可用 Google 登录进入后重设，请妥善保管 PIN。
        </p>
      </div>
    </section>
  );
}

function ShareCenter({ active, go, onDone, onFail }: {
  active: Profile | null; go: (v: View) => void;
  onDone: (m: string) => void; onFail: (e: unknown) => void;
}) {
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<SharePreview | null>(null);
  const shares = useQuery({ queryKey: ["shares"], queryFn: () => api.listShares({}) });
  const previewMut = useMutation({
    mutationFn: () => api.previewShare({ code: code.trim() }),
    onSuccess: (r) => setPreview(r.preview),
    onError: onFail,
  });
  const importMut = useMutation({
    mutationFn: () => api.importShare({ code: code.trim() }),
    onSuccess: (r) => {
      qc.invalidateQueries();
      onDone(r.message);
      if (r.kind === "material") go({ name: "material", id: r.newId });
      else if (r.kind === "set") go({ name: "quiz", setId: r.newId });
      else if (r.kind === "listening") go({ name: "audio", tab: "listening", listeningId: r.newId });
      else if (r.kind === "writing") go({ name: "writing" });
    },
    onError: onFail,
  });
  const revoke = useMutation({
    mutationFn: (id: number) => api.revokeShare({ id }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["shares"] }); onDone("分享已撤销，分享码立即失效。"); },
    onError: onFail,
  });

  return (
    <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="分享中心">
      <h2 className="font-serif-cn flex items-center gap-2 text-lg font-bold">
        <Share2 className="h-5 w-5 text-[var(--teal)]" aria-hidden />分享中心
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
        在资料、题集、听力、写作批改与进度页点「分享」即可生成分享码。接收者打开本站网址后，
        再在这里输入分享码：先预览来源、权限与内容，再决定是否导入为副本（不影响原作者数据）。
      </p>
      <div className="mt-3 flex gap-2">
        <label htmlFor="share-code-input" className="sr-only">输入分享码</label>
        <input id="share-code-input" {...FIELDS.previewShare.code} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="输入分享码，如 ABCD-EFGH-JKLM-NPQR" autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-mono" />
        <button type="button" disabled={previewMut.isPending || code.trim().length < 4}
          onClick={() => previewMut.mutate()}
          className="shrink-0 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-60">
          {previewMut.isPending ? "预览中…" : "预览"}
        </button>
      </div>
      {preview && (
        <SharePreviewView preview={preview} importing={importMut.isPending}
          onImport={active ? () => importMut.mutate() : undefined} />
      )}
      {preview && !active && (
        <p className="mt-2 text-sm text-[var(--amber)]">游客模式只能预览；导入前请先创建或选择学习者档案。</p>
      )}

      <h3 className="mt-5 font-bold">我的分享</h3>
      {shares.isPending ? <p className="mt-2 text-sm text-[var(--dim)]"><Spinner label="加载分享…" /></p>
        : !shares.data?.shares.length ? (
          <p className="mt-2 text-sm text-[var(--dim)]">还没有创建分享。所有内容默认私有。</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {shares.data.shares.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-lg bg-[var(--surface2)] px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{s.kindLabel}《{s.title}》</p>
                  <p className="text-xs text-[var(--dim)]">
                    {PERM_LABEL[s.permission] ?? s.permission} · {
                      s.status === "active" ? "有效" : s.status === "expired" ? "已过期" : "已撤销"}
                    {s.expiresAt ? ` · 至 ${new Date(s.expiresAt).toLocaleDateString("zh-CN")}` : " · 长期"}
                    {` · 预览 ${s.viewCount} 次 · 导入 ${s.importCount} 次`}
                  </p>
                </div>
                {s.status === "active" && (
                  <button type="button" disabled={revoke.isPending} onClick={() => revoke.mutate(s.id)}
                    aria-label={`撤销分享 ${s.title}`}
                    className="shrink-0 rounded-full bg-[var(--coral-bg)] px-3.5 py-2 text-sm font-semibold text-[var(--coral)] disabled:opacity-60">
                    撤销
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

function GroupSection({ active, go, onDone, onFail }: {
  active: Profile | null; go: (v: View) => void;
  onDone: (m: string) => void; onFail: (e: unknown) => void;
}) {
  const qc = useQueryClient();
  const groups = useQuery({ queryKey: ["groups"], queryFn: () => api.listGroups({}) });
  const dashboard = useQuery({ queryKey: ["dashboard"], queryFn: () => api.getDashboard({}) });
  const [groupName, setGroupName] = useState("");
  const [leaderboard, setLeaderboard] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [inviteCodes, setInviteCodes] = useState<Record<number, string>>({});
  const [previews, setPreviews] = useState<Record<number, SharePreview>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<number, string>>({});
  const [sharePick, setSharePick] = useState<Record<number, string>>({});

  const invalidate = () => qc.invalidateQueries({ queryKey: ["groups"] });
  const create = useMutation({
    mutationFn: () => api.createGroup({ name: groupName.trim(), leaderboardEnabled: leaderboard }),
    onSuccess: (r) => {
      invalidate();
      setInviteCodes((v) => ({ ...v, [r.groupId]: r.inviteCode }));
      setGroupName("");
      onDone(`学习小组已创建，邀请码 ${r.inviteCode}（只显示这一次，可在小组内重置）。`);
    },
    onError: onFail,
  });
  const join = useMutation({
    mutationFn: () => api.joinGroup({ code: joinCode.trim() }),
    onSuccess: (r) => { invalidate(); setJoinCode(""); onDone(r.message); },
    onError: onFail,
  });
  const regen = useMutation({
    mutationFn: (groupId: number) => api.regenerateGroupInvite({ groupId }),
    onSuccess: (r, groupId) => {
      setInviteCodes((v) => ({ ...v, [groupId]: r.inviteCode }));
      onDone(`新邀请码：${r.inviteCode}，旧邀请码已失效。`);
    },
    onError: onFail,
  });
  const setRole = useMutation({
    mutationFn: (args: { groupId: number; profileId: number; role: "admin" | "member" | "viewer" }) =>
      api.setGroupMemberRole(args),
    onSuccess: () => { invalidate(); onDone("成员角色已更新。"); },
    onError: onFail,
  });
  const leave = useMutation({
    mutationFn: (args: { groupId: number; profileId: number | null }) => api.leaveGroup(args),
    onSuccess: () => { invalidate(); onDone("已退出/移除成员。"); },
    onError: onFail,
  });
  const toggleLeaderboard = useMutation({
    mutationFn: (args: { groupId: number; name: string; leaderboardEnabled: boolean }) => api.updateGroup(args),
    onSuccess: () => { invalidate(); onDone("小组设置已更新。"); },
    onError: onFail,
  });
  const previewItem = useMutation({
    mutationFn: (itemId: number) => api.previewGroupItem({ itemId }),
    onSuccess: (r, itemId) => setPreviews((v) => ({ ...v, [itemId]: r.preview })),
    onError: onFail,
  });
  const importItem = useMutation({
    mutationFn: (itemId: number) => api.importGroupItem({ itemId }),
    onSuccess: (r) => {
      qc.invalidateQueries();
      onDone(r.message);
      if (r.kind === "material") go({ name: "material", id: r.newId });
      else if (r.kind === "set") go({ name: "quiz", setId: r.newId });
      else if (r.kind === "listening") go({ name: "audio", tab: "listening", listeningId: r.newId });
      else if (r.kind === "writing") go({ name: "writing" });
    },
    onError: onFail,
  });
  const like = useMutation({
    mutationFn: (itemId: number) => api.likeGroupItem({ itemId }),
    onSuccess: invalidate,
    onError: onFail,
  });
  const comment = useMutation({
    mutationFn: (itemId: number) => api.commentGroupItem({ itemId, content: (commentDrafts[itemId] ?? "").trim() }),
    onSuccess: (_r, itemId) => {
      invalidate();
      setCommentDrafts((v) => ({ ...v, [itemId]: "" }));
    },
    onError: onFail,
  });
  const sharePickMut = useMutation({
    mutationFn: (groupId: number) => {
      const pick = sharePick[groupId] ?? "";
      const [kind, ref] = pick.split(":");
      if (!kind || !ref) throw new Error("请先选择要分享到小组的内容。");
      return api.shareToGroup({
        groupId, kind: kind as ShareKind, refId: Number(ref),
        permission: kind === "progress" ? "view" : "copy",
        include: EMPTY_INCLUDE,
      });
    },
    onSuccess: (r) => { invalidate(); onDone(`已把《${r.title}》分享到小组。`); },
    onError: onFail,
  });

  const pickOptions: { value: string; label: string }[] = [
    ...(dashboard.data?.materials ?? []).flatMap((m) => [
      { value: `material:${m.id}`, label: `资料《${m.title}》` },
      ...(m.guideCount > 0 ? [{ value: `guide:${m.id}`, label: `复习指南《${m.title}》` }] : []),
      ...(m.cardCount > 0 ? [{ value: `cards:${m.id}`, label: `记忆卡片《${m.title}》（${m.cardCount} 张）` }] : []),
    ]),
    ...(dashboard.data?.recentSets ?? []).map((s) => ({ value: `set:${s.id}`, label: `题集《${s.title}》` })),
    ...(active?.privacy.showProgressInGroups ? [{ value: "progress:0", label: "我的学习进度报告（仅查看）" }] : []),
  ];

  return (
    <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="学习小组">
      <h2 className="font-serif-cn flex items-center gap-2 text-lg font-bold">
        <Users className="h-5 w-5 text-[var(--teal)]" aria-hidden />学习小组 / 共同学习
      </h2>
      {!active ? (
        <p className="mt-2 text-sm text-[var(--dim)]">游客模式不能创建或加入小组。请先创建或选择学习者档案。</p>
      ) : (
        <>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-[var(--radius)] bg-[var(--surface2)] p-3">
              <label htmlFor="group-name" className="text-sm font-semibold">创建小组</label>
              <input id="group-name" {...FIELDS.createGroup.name} value={groupName}
                onChange={(e) => setGroupName(e.target.value)} placeholder="例如：AP Biology 冲刺组"
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5" />
              <label className="mt-2 flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5" checked={leaderboard}
                  onChange={(e) => setLeaderboard(e.target.checked)} />
                开启排行榜/进度对比（默认关闭，成员还需各自同意显示）
              </label>
              <button type="button" disabled={create.isPending || !groupName.trim()} onClick={() => create.mutate()}
                className="mt-2 w-full rounded-full bg-[var(--accent)] py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-60">
                {create.isPending ? "创建中…" : "创建小组并生成邀请码"}
              </button>
            </div>
            <div className="rounded-[var(--radius)] bg-[var(--surface2)] p-3">
              <label htmlFor="group-join-code" className="text-sm font-semibold">用邀请码加入</label>
              <input id="group-join-code" {...FIELDS.joinGroup.code} value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="输入小组邀请码" autoComplete="off"
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-mono" />
              <p className="mt-2 text-xs text-[var(--dim)]">以当前档案「{active.name}」加入。邀请码只在本站内有效。</p>
              <button type="button" disabled={join.isPending || joinCode.trim().length < 4} onClick={() => join.mutate()}
                className="mt-2 w-full rounded-full bg-[var(--teal-bg)] py-2.5 font-semibold text-[var(--teal)] disabled:opacity-60">
                {join.isPending ? "加入中…" : "加入小组"}
              </button>
            </div>
          </div>

          {groups.isPending ? <p className="mt-4 text-sm text-[var(--dim)]"><Spinner label="加载小组…" /></p>
            : !groups.data?.groups.length ? <p className="mt-4 text-sm text-[var(--dim)]">当前档案还没有加入任何小组。</p>
            : groups.data.groups.map((g) => (
              <div key={g.id} className="mt-4 rounded-[var(--radius)] bg-[var(--surface2)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold">{g.name}</h3>
                  <span className="text-xs text-[var(--dim)]">
                    我的角色：{g.myRole === "admin" ? "管理员" : g.myRole === "viewer" ? "仅查看" : "成员"}
                    {g.leaderboardEnabled ? " · 排行榜已开启" : " · 排行榜关闭"}
                  </span>
                </div>
                {inviteCodes[g.id] && (
                  <p className="mt-2 rounded-lg bg-[var(--surface)] px-3 py-2 text-sm">
                    邀请码：<span className="font-mono font-bold tracking-widest">{inviteCodes[g.id]}</span>
                    <button type="button" className="ml-2 font-medium text-[var(--teal)]"
                      onClick={async () => onDone(await copyText(inviteCodes[g.id] ?? "") ? "邀请码已复制。" : "复制失败，请手动抄写邀请码。")}>
                      复制
                    </button>
                  </p>
                )}
                <ul className="mt-3 space-y-2" aria-label={`${g.name} 成员`}>
                  {g.members.map((m) => (
                    <li key={m.profileId} className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--surface)] px-3 py-2">
                      <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold text-white"
                        style={{ backgroundColor: m.color }}>{m.name.trim().slice(0, 1).toUpperCase()}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{m.name}</span>
                        <span className="block text-xs text-[var(--dim)]">
                          {m.role === "admin" ? "管理员" : m.role === "viewer" ? "仅查看" : "成员"}
                          {m.stats ? ` · 正确率 ${m.stats.accuracy === null ? "暂无" : `${m.stats.accuracy}%`}（${m.stats.attemptCount} 题）· 已掌握卡片 ${m.stats.masteredCards}` : ""}
                        </span>
                      </span>
                      {g.myRole === "admin" && m.profileId !== active.id && (
                        <>
                          <label htmlFor={`role-${g.id}-${m.profileId}`} className="sr-only">{m.name} 的角色</label>
                          <select id={`role-${g.id}-${m.profileId}`} value={m.role}
                            onChange={(e) => setRole.mutate({
                              groupId: g.id, profileId: m.profileId,
                              role: e.target.value as "admin" | "member" | "viewer",
                            })}
                            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-sm">
                            <option value="admin">管理员</option>
                            <option value="member">成员</option>
                            <option value="viewer">仅查看</option>
                          </select>
                          <button type="button" disabled={leave.isPending}
                            onClick={() => leave.mutate({ groupId: g.id, profileId: m.profileId })}
                            aria-label={`移除成员 ${m.name}`}
                            className="rounded-full bg-[var(--coral-bg)] px-3 py-1.5 text-sm font-semibold text-[var(--coral)] disabled:opacity-60">
                            移除
                          </button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  {g.myRole === "admin" && (
                    <>
                      <button type="button" disabled={regen.isPending} onClick={() => regen.mutate(g.id)}
                        className="rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-semibold disabled:opacity-60">
                        重置邀请码
                      </button>
                      <button type="button" disabled={toggleLeaderboard.isPending}
                        onClick={() => toggleLeaderboard.mutate({
                          groupId: g.id, name: g.name, leaderboardEnabled: !g.leaderboardEnabled,
                        })}
                        className="rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-semibold disabled:opacity-60">
                        {g.leaderboardEnabled ? "关闭排行榜" : "开启排行榜"}
                      </button>
                    </>
                  )}
                  <button type="button" disabled={leave.isPending}
                    onClick={() => leave.mutate({ groupId: g.id, profileId: null })}
                    className="rounded-full bg-[var(--coral-bg)] px-3.5 py-2 text-sm font-semibold text-[var(--coral)] disabled:opacity-60">
                    退出小组
                  </button>
                </div>

                {g.myRole !== "viewer" && (
                  <div className="mt-3 flex gap-2">
                    <label htmlFor={`group-share-pick-${g.id}`} className="sr-only">选择分享到{g.name}的内容</label>
                    <select id={`group-share-pick-${g.id}`} value={sharePick[g.id] ?? ""}
                      onChange={(e) => setSharePick((v) => ({ ...v, [g.id]: e.target.value }))}
                      className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
                      <option value="">选择要分享到小组的内容…</option>
                      {pickOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <button type="button" disabled={sharePickMut.isPending || !sharePick[g.id]}
                      onClick={() => sharePickMut.mutate(g.id)}
                      className="shrink-0 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-60">
                      分享
                    </button>
                  </div>
                )}

                <h4 className="mt-4 text-sm font-bold">小组共享内容</h4>
                {g.items.length === 0 ? (
                  <p className="mt-1 text-sm text-[var(--dim)]">还没有共享内容。成员可把资料、卡片组、题集分享进来一起练习。</p>
                ) : (
                  <ul className="mt-2 space-y-3">
                    {g.items.map((item) => (
                      <li key={item.id} className="rounded-lg bg-[var(--surface)] p-3">
                        <p className="text-sm font-semibold">{item.kindLabel}《{item.title}》</p>
                        <p className="mt-0.5 text-xs text-[var(--dim)]">
                          {item.sharedBy} 分享 · {PERM_LABEL[item.permission] ?? item.permission}
                          {item.status !== "active" ? ` · ${item.status === "expired" ? "已过期" : "已撤销"}` : ""}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button type="button" disabled={previewItem.isPending || item.status !== "active"}
                            onClick={() => previewItem.mutate(item.id)}
                            className="rounded-full bg-[var(--surface2)] px-3.5 py-2 text-sm font-semibold disabled:opacity-60">
                            预览
                          </button>
                          <button type="button" disabled={like.isPending} onClick={() => like.mutate(item.id)}
                            aria-pressed={item.likedByMe} aria-label={`点赞 ${item.title}`}
                            className={`inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-sm font-semibold ${item.likedByMe ? "bg-[var(--coral-bg)] text-[var(--coral)]" : "bg-[var(--surface2)]"}`}>
                            <Heart className="h-4 w-4" aria-hidden />{item.likeCount}
                          </button>
                        </div>
                        {previews[item.id] && (
                          <SharePreviewView preview={previews[item.id]!} importing={importItem.isPending}
                            onImport={g.myRole === "viewer" ? undefined : () => importItem.mutate(item.id)} />
                        )}
                        {item.comments.length > 0 && (
                          <ul className="mt-2 space-y-1 text-sm">
                            {item.comments.map((c) => (
                              <li key={c.id}><span className="font-semibold">{c.author}：</span>{c.content}</li>
                            ))}
                          </ul>
                        )}
                        {g.myRole !== "viewer" && (
                          <div className="mt-2 flex gap-2">
                            <label htmlFor={`comment-${item.id}`} className="sr-only">留言给{item.title}</label>
                            <input id={`comment-${item.id}`} {...FIELDS.commentGroupItem.content}
                              value={commentDrafts[item.id] ?? ""}
                              onChange={(e) => setCommentDrafts((v) => ({ ...v, [item.id]: e.target.value }))}
                              placeholder="留言…" className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2" />
                            <button type="button" disabled={comment.isPending || !(commentDrafts[item.id] ?? "").trim()}
                              onClick={() => comment.mutate(item.id)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface2)] px-3.5 py-2 text-sm font-semibold disabled:opacity-60">
                              <MessageSquare className="h-4 w-4" aria-hidden />留言
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
        </>
      )}
    </section>
  );
}

function DataSection({ profile, onDone, onFail }: {
  profile: Profile; onDone: (m: string) => void; onFail: (e: unknown) => void;
}) {
  const exportMut = useMutation({
    mutationFn: (format: "json" | "text") => api.exportProfile({ format }),
    onSuccess: (r) => {
      downloadText(r.filename, r.content);
      onDone(`已导出「${profile.name}」的数据文件 ${r.filename}。`);
    },
    onError: onFail,
  });
  return (
    <section className="rounded-[var(--radius)] bg-[var(--surface)] p-5" aria-label="数据导出与删除">
      <h2 className="font-serif-cn text-lg font-bold">数据导出</h2>
      <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
        导出当前档案的资料、指南、卡片、题集与答题、听力稿、口语转写与反馈、写作与批改、导师对话。
        音频/录音文件本身不包含在导出中（JSON 中会注明）。
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={exportMut.isPending} onClick={() => exportMut.mutate("json")}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-60">
          <Download className="h-4 w-4" aria-hidden />导出 JSON
        </button>
        <button type="button" disabled={exportMut.isPending} onClick={() => exportMut.mutate("text")}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface2)] px-4 py-2.5 font-semibold disabled:opacity-60">
          <Download className="h-4 w-4" aria-hidden />导出可读文本
        </button>
      </div>
      <p className="mt-3 text-sm text-[var(--dim)]">
        删除当前档案及全部数据：在上方档案列表中点「删除档案」，输入昵称{profile.hasPin ? "与 PIN" : ""}二次确认。
        {profile.googleEmail ? "解除 Google 绑定在上方登录卡片里。" : ""}
      </p>
    </section>
  );
}

