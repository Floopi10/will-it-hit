import table from "./words.json" with { type: "json" };

// A linear model over words, fitted on 4.8K public X posts. The table holds one rarity and one
// weight per word (words used by at least 6 authors) and no post texts.
// Checked on authors the model had never seen: it said 40-60% and 50% of those posts passed
// 10K views; it said under 10% and 6% did. Follower count alone does most of the work
// (AUC 0.67), the text adds the rest (0.70), so treat the number as a nudge, not a verdict.
const WORDS = table.w as unknown as Record<string, [number, number]>;
const A = -5.5301556, B = 1.1900731, C = 2.9211394;
const SLOPE = 0.5151495, ICPT = 1.7691088, TEXT = 1.264, Q25 = -0.435, Q75 = 0.307;

// id, author, text, views, followers
export type Post = [string, string, string, number, number];
export interface Match { id: string; author: string; text: string; views: number; followers: number; score: number }
export interface Forecast { chance: number; low: number; high: number; signal: number }

const STOP = new Set("the and for that you this with are not was but from have your one all can what just out has they how into who its it's is it to of in on a an as at be by or if my we".split(" "));
export const words = (s: string) => (s.toLowerCase().replace(/https?:\/\/\S+/g, "").match(/[\p{L}\p{N}][\p{L}\p{N}'+.-]+/gu) ?? []).map((w) => w.replace(/^[.'-]+|[.'-]+$/g, "")).filter((w) => w.length > 2 && !STOP.has(w));
const count = (ws: string[]) => { const m = new Map<string, number>(); for (const w of ws) m.set(w, (m.get(w) ?? 0) + 1); return m; };
const reach = (followers: number) => Math.log10(Math.max(50, followers));

export function forecast(draft: string, followers: number): Forecast {
  let dot = 0, len = 0;
  for (const [w, n] of count(words(draft))) {
    const e = Object.prototype.hasOwnProperty.call(WORDS, w) ? WORDS[w] : null;
    if (!e) continue;
    const x = (1 + Math.log(n)) * e[0];
    dot += x * e[1]; len += x * x;
  }
  const signal = len ? dot / Math.sqrt(len) : 0, f = reach(followers), mid = SLOPE * f + ICPT + TEXT * signal;
  return { chance: 1 / (1 + Math.exp(-(A + B * f + C * signal))), low: 10 ** (mid + Q25), high: 10 ** (mid + Q75), signal };
}

// Closest posts among the user's own imported bookmarks. Evidence to look at, not part of the forecast.
export class Examples {
  private idf = new Map<string, number>();
  private index = new Map<string, [number, number][]>();
  constructor(public posts: Post[]) {
    const tf = posts.map((p) => count(words(p[2]))), df = new Map<string, number>();
    for (const c of tf) for (const w of c.keys()) df.set(w, (df.get(w) ?? 0) + 1);
    for (const [w, n] of df) if (n >= 2) this.idf.set(w, Math.log(1 + posts.length / n));
    tf.forEach((c, i) => { for (const [w, x] of this.vec(c)) { const l = this.index.get(w); if (l) l.push([i, x]); else this.index.set(w, [[i, x]]); } });
  }
  private vec(c: Map<string, number>) {
    const v = new Map<string, number>(); let s = 0;
    for (const [w, n] of c) { const f = this.idf.get(w); if (f) { const x = (1 + Math.log(n)) * f; v.set(w, x); s += x * x; } }
    s = Math.sqrt(s) || 1; for (const [w, x] of v) v.set(w, x / s);
    return v;
  }
  closest(draft: string, k = 20, skipAuthor = ""): Match[] {
    const score = new Float64Array(this.posts.length), skip = skipAuthor.toLowerCase();
    for (const [w, x] of this.vec(count(words(draft)))) for (const [i, y] of this.index.get(w) ?? []) score[i] += x * y;
    return [...score.keys()].filter((i) => score[i] > 0.05 && (!skip || this.posts[i][1].toLowerCase() !== skip)).sort((a, b) => score[b] - score[a]).slice(0, k)
      .map((i) => { const [id, author, text, views, followers] = this.posts[i]; return { id, author, text, views, followers, score: score[i] }; });
  }
}

export interface Check { ok: boolean; text: string }
export function checks(draft: string): Check[] {
  const s = draft.trim(), hook = s.slice(0, 280), first = s.split("\n").find((l) => l.trim()) ?? "";
  const c = (ok: boolean, text: string): Check => ({ ok, text });
  return [
    c(first.length > 0 && first.length <= 250, "Hook fits before “Show more” (under 250 characters)"),
    c(/\d/.test(hook), "Hook has a concrete number"),
    c(/\s[A-Z][a-z]+|[A-Z]{2,}|^[A-Z][a-z]+ [A-Z]/.test(hook), "Hook names someone or something"),
    c(!/\b(bookmark|save|share|repost|follow)\b.{0,20}\b(this|it|me|for)\b/i.test(s), "No begging for saves or follows"),
    c(!/(^|\s)#\w/.test(s), "No hashtags"),
    c(!/https?:\/\//.test(s), "No links in the body"),
    c(!/—|--/.test(s), "No long dashes"),
  ];
}
