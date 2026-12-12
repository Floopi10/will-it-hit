import { requestUrl } from "obsidian";

interface Answer { tweet?: { views?: number | null; text?: string; author?: { followers?: number } } }
export interface Seen { views: number; followers: number; text: string }

// fxtwitter.com is a free public mirror of X. It gets the post id and nothing else.
export async function fetchPost(id: string): Promise<Seen | null> {
  try {
    const r = await requestUrl({ url: `https://api.fxtwitter.com/i/status/${id}`, throw: false });
    const p = r.status === 200 ? (r.json as Answer).tweet : undefined;
    return p ? { views: p.views ?? 0, followers: p.author?.followers ?? 0, text: p.text ?? "" } : null;
  } catch { return null; }
}
