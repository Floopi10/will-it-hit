export const compact = (n: number): string => {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "K";
  return String(Math.round(n));
};

// Whole lines from the top until there is enough to understand what the post is about.
export const opening = (text: string, max = 200): string => {
  let out = "";
  for (const l of text.replace(/https?:\/\/\S+/g, "").split("\n").map((x) => x.trim())) {
    if (!l) continue;
    if (out.length >= 60) break;
    out = out ? `${out} ${l}` : l;
  }
  return out.length > max ? out.slice(0, max - 1).trimEnd() + "…" : out;
};
