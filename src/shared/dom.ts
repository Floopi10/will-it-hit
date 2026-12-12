import type { Tweet } from "./core";

export interface PageRead { tweets: Tweet[]; followers: number; loggedIn: boolean }

// Reads posts from the rendered X page. Works on both X front-ends (the old one with
// data-testid and the new one without) because it relies only on status links and on the
// "12 replies, 4 reposts, 138201 views" label every post carries.
// Self-contained on purpose: its source is injected into the page.
export function readPage(): PageRead {
  const num = (s: string) => parseInt(s.replace(/[^\d]/g, ""), 10) || 0;
  const short = (s: string) => {
    const m = s.replace(/[\u00a0\u202f]/g, " ").match(/(\d[\d ]*(?:[.,]\d+)?)\s*(тыс|млн|K|M)?/i);
    if (!m) return 0;
    const unit = (m[2] || "").toLowerCase();
    if (!unit) return parseInt(m[1].replace(/[^\d]/g, ""), 10) || 0;
    const base = parseFloat(m[1].replace(/ /g, "").replace(",", ".")) || 0;
    return Math.round(base * (unit === "m" || unit === "млн" ? 1e6 : 1e3));
  };
  const out: Tweet[] = [];
  const fol = document.querySelector('a[href$="/verified_followers"], a[href$="/followers"]') as HTMLElement | null;
  const followers = fol ? short(fol.innerText) : 0;
  const owner = fol ? (fol.getAttribute("href") || "").split("/")[1].toLowerCase() : "";
  for (const a of Array.from(document.querySelectorAll("article"))) {
    if (a.parentElement && a.parentElement.closest("article")) continue; // quoted post inside another
    const mine = <E extends Element>(sel: string) =>
      (Array.from(a.querySelectorAll(sel)) as E[]).filter((e) => e.closest("article") === a && !e.closest('[data-slot="embedded-tweet-frame"]'));
    const link = mine<HTMLAnchorElement>('a[href*="/status/"]')
      .map((l) => (l.getAttribute("href") || "").match(/^\/(\w+)\/status\/(\d+)$/))
      .find((m) => m);
    if (!link) continue;
    const label = mine<HTMLElement>('[role="group"][aria-label]').map((g) => g.getAttribute("aria-label") || "").filter((l) => /\d/.test(l)).pop() || "";
    if (!label) continue; // no counters: an ad or a placeholder
    const parts = label.split(/,\s+/);
    const pick = (re: RegExp) => { const p = parts.find((x) => re.test(x)); return p ? num(p) : 0; };
    let views = pick(/view|просмотр/i);
    if (!views && !/view|просмотр|like|нрав/i.test(label)) views = num(parts[parts.length - 1]); // other languages: views come last
    const body = mine<HTMLElement>('[data-testid="tweetText"]')[0] || mine<HTMLElement>("div[lang]")[0];
    let text = "";
    if (body) {
      const c = body.cloneNode(true) as HTMLElement;
      c.querySelectorAll("button").forEach((b) => b.remove());
      c.querySelectorAll("img[alt]").forEach((i) => i.replaceWith(i.getAttribute("alt") || ""));
      text = (c.textContent || "").trim();
    }
    const video = mine('video, [data-testid="videoPlayer"], [data-testid="previewInterstitial"]').length > 0;
    const photo = mine<HTMLImageElement>('img[src*="pbs.twimg.com/media"]').length > 0;
    const ms = Number((BigInt(link[2]) >> BigInt(22)) + BigInt("1288834974657")); // the id itself holds the exact time
    const author = link[1].toLowerCase();
    out.push({
      id: link[2], text, createdAt: new Date(ms).toISOString(), author, authorName: link[1],
      followers: author === owner ? followers : 0, views,
      likes: pick(/like|нрав/i), reposts: pick(/repost|репост/i), replies: pick(/repl|ответ/i), quotes: 0, bookmarks: pick(/bookmark|заклад/i),
      isRetweet: false, isReply: /^(Replying to|В ответ)/m.test(a.innerText || ""), isQuote: !!a.querySelector('article, [data-slot="embedded-tweet-frame"]'),
      media: video ? "video" : photo ? "photo" : "text",
    });
  }
  return { tweets: out, followers, loggedIn: /(^|; )twid=/.test(document.cookie) };
}
