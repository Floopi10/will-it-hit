// Pure logic: no Obsidian, no DOM. Tested in test/core.test.ts.

export interface Tweet {
  id: string;
  text: string;
  createdAt: string; // ISO
  author: string; // screen_name, lowercase
  authorName: string;
  followers: number;
  views: number;
  likes: number;
  reposts: number;
  replies: number;
  quotes: number;
  bookmarks: number;
  isRetweet: boolean;
  isReply: boolean;
  isQuote: boolean;
  media: string; // "video" | "photo" | "gif" | "text"
}

// Walks any X GraphQL response and returns the tweets in it.
// Self-contained on purpose: its source is injected into the X page as-is
// (see interceptor.ts), so it must not reference anything outside itself.
export function extractTweets(root: unknown): Tweet[] {
  const out: Tweet[] = [];
  const seen: Record<string, boolean> = {};
  const num = (v: unknown): number => {
    const n = typeof v === "string" ? parseInt(v, 10) : typeof v === "number" ? v : 0;
    return isFinite(n) ? n : 0;
  };
  const visit = (node: any, depth: number): void => {
    if (!node || typeof node !== "object" || depth > 40) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, depth + 1);
      return;
    }
    let t = node;
    if (t.__typename === "TweetWithVisibilityResults" && t.tweet) t = t.tweet;
    const legacy = t.legacy;
    const userResult = t.core && t.core.user_results && t.core.user_results.result;
    if (legacy && typeof legacy.full_text === "string" && userResult && (t.rest_id || legacy.id_str)) {
      const id = String(t.rest_id || legacy.id_str);
      if (!seen[id]) {
        seen[id] = true;
        const ul = userResult.legacy || {};
        const uc = userResult.core || {};
        const screen = String(uc.screen_name || ul.screen_name || "").toLowerCase();
        const note = t.note_tweet && t.note_tweet.note_tweet_results && t.note_tweet.note_tweet_results.result;
        const media = (legacy.extended_entities && legacy.extended_entities.media) || (legacy.entities && legacy.entities.media) || [];
        let kind = "text";
        for (const m of media) {
          if (m.type === "video") { kind = "video"; break; }
          if (m.type === "animated_gif") kind = "gif";
          else if (m.type === "photo" && kind === "text") kind = "photo";
        }
        const created = new Date(legacy.created_at);
        out.push({
          id,
          text: String((note && note.text) || legacy.full_text),
          createdAt: isNaN(created.getTime()) ? "" : created.toISOString(),
          author: screen,
          authorName: String(uc.name || ul.name || screen),
          followers: num(ul.followers_count),
          views: num(t.views && t.views.count),
          likes: num(legacy.favorite_count),
          reposts: num(legacy.retweet_count),
          replies: num(legacy.reply_count),
          quotes: num(legacy.quote_count),
          bookmarks: num(legacy.bookmark_count),
          isRetweet: !!legacy.retweeted_status_result,
          isReply: !!legacy.in_reply_to_status_id_str,
          isQuote: !!legacy.is_quote_status,
          media: kind,
        });
      }
    }
    for (const key in node) {
      if (key !== "__proto__") visit(node[key], depth + 1);
    }
  };
  visit(root, 0);
  return out;
}

export const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export const compact = (n: number): string => {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "K";
  return String(Math.round(n));
};

export const firstLine = (text: string, max = 120): string => {
  const line = text.replace(/https?:\/\/\S+/g, "").split("\n").map((l) => l.trim()).find((l) => l) || "";
  return line.length > max ? line.slice(0, max - 1) + "…" : line;
};

// Whole lines from the top until there is enough to understand what the post is about.
export const opening = (text: string, max = 200): string => {
  let out = "";
  for (const l of text.replace(/https?:\/\/\S+/g, "").split("\n").map((x) => x.trim())) { if (!l) continue; if (out.length >= 60) break; out = out ? `${out} ${l}` : l; }
  return out.length > max ? out.slice(0, max - 1).trimEnd() + "…" : out;
};

export const ownPosts = (tweets: Tweet[], handle: string): Tweet[] =>
  tweets.filter((t) => t.author === handle.toLowerCase() && !t.isRetweet && !t.isReply);
