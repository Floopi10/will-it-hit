import { ItemView, MarkdownView, Notice, Plugin, PluginSettingTab, Setting, TFile, WorkspaceLeaf, normalizePath, type App } from "obsidian";
import { Examples, checks, forecast, type Post } from "./model";
import { compact, opening } from "./text";
import { fetchPost } from "./views";

const VIEW = "will-it-hit-view";
interface Settings { followers: number; handle: string; bookmarks: string }
const DEF: Settings = { followers: 1000, handle: "", bookmarks: "X Bookmarks" };

export default class WillItHit extends Plugin {
  settings = { ...DEF };
  private loaded: Examples | null = null;
  async onload() {
    this.settings = { ...DEF, ...((await this.loadData()) as Partial<Settings> | null) };
    this.registerView(VIEW, (l) => new HitView(l, this));
    this.addRibbonIcon("flame", "Will It Hit", () => void this.open());
    this.addCommand({ id: "check", name: "Check this draft", callback: () => void this.open() });
    this.addCommand({ id: "learn", name: "Add my saved posts as examples", callback: () => void this.learn() });
    this.addSettingTab(new Tab(this.app, this));
  }
  async open() {
    const ws = this.app.workspace;
    let l: WorkspaceLeaf | null = ws.getLeavesOfType(VIEW)[0] ?? null;
    if (!l) { l = ws.getRightLeaf(false); await l?.setViewState({ type: VIEW, active: true }); }
    if (!l) return;
    await l.loadIfDeferred();
    await ws.revealLeaf(l);
    if (l.view instanceof HitView) await l.view.refresh(true);
  }
  private get examplesPath() { return normalizePath(`${this.manifest.dir}/examples.json`); }
  async examples(): Promise<Examples> {
    if (this.loaded) return this.loaded;
    let posts: Post[] = [];
    try { posts = (JSON.parse(await this.app.vault.adapter.read(this.examplesPath)) as { posts: Post[] }).posts; } catch { /* nothing saved yet */ }
    return (this.loaded = new Examples(posts));
  }
  // Takes bookmark notes it hasn't seen and looks up how many views each one got.
  async learn(limit = 300) {
    const ex = await this.examples(), known = new Set(ex.posts.map((p) => p[0])), root = normalizePath(this.settings.bookmarks) + "/";
    const add: Post[] = []; let seen = 0;
    const n = new Notice("Reading bookmarks…", 0);
    try {
      for (const f of this.app.vault.getMarkdownFiles()) {
        if (!f.path.startsWith(root) || seen >= limit) continue;
        const fm = this.app.metadataCache.getFileCache(f)?.frontmatter as { id?: string | number; username?: string } | undefined, id = String(fm?.id ?? "");
        if (!/^\d+$/.test(id) || known.has(id)) continue;
        seen++;
        const p = await fetchPost(id);
        if (p?.views && p.text.length > 40) add.push([id, (fm?.username ?? "").replace("@", ""), p.text.slice(0, 1500), p.views, p.followers]);
        n.setMessage(`Checking views: ${seen}`);
        await sleep(400);
      }
      if (add.length) { this.loaded = new Examples([...ex.posts, ...add]); await this.app.vault.adapter.write(this.examplesPath, JSON.stringify({ version: 1, posts: this.loaded.posts })); }
    } finally { n.hide(); }
    new Notice(`Added ${add.length} posts.`);
  }
}
const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

class HitView extends ItemView {
  private file: TFile | null = null; private text = ""; private timer = 0;
  constructor(l: WorkspaceLeaf, private p: WillItHit) { super(l); }
  getViewType() { return VIEW; }
  getDisplayText() { return "Will It Hit"; }
  getIcon() { return "flame"; }
  async onOpen() {
    this.contentEl.addClass("wh-root");
    this.registerEvent(this.app.workspace.on("active-leaf-change", (l) => { if (l?.view instanceof MarkdownView) void this.refresh(); }));
    this.registerEvent(this.app.workspace.on("editor-change", () => { window.clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.refresh(), 700); }));
    await this.refresh(true);
  }
  async onClose() { window.clearTimeout(this.timer); }
  private draft(): string | null {
    const v = this.app.workspace.getActiveViewOfType(MarkdownView) ?? this.app.workspace.getLeavesOfType("markdown").map((l) => l.view).find((x): x is MarkdownView => x instanceof MarkdownView && x.file === this.file);
    if (!v?.file) return null;
    this.file = v.file;
    const sel = v.editor?.getSelection?.();
    return (sel && sel.length > 30 ? sel : v.getViewData()).replace(/^---\n[\s\S]*?\n---\n/, "").replace(/^#{1,6} .*$/gm, "").trim();
  }
  async refresh(force = false) {
    const d = this.draft();
    if (d === null && !force) return;
    if (d !== null && d === this.text && !force) return;
    this.text = d ?? this.text;
    const ex = await this.p.examples(), el = this.contentEl; el.empty();
    if (this.text.length < 20) return void el.createEl("p", { cls: "wh-empty", text: "Open a note with your draft. The forecast updates while you type." });
    const f = forecast(this.text, this.p.settings.followers), near = ex.closest(this.text, 20, this.p.settings.handle);
    const pct = Math.round(f.chance * 100), tone = pct >= 40 ? "hot" : pct >= 20 ? "warm" : "cold";
    const top = el.createDiv({ cls: `wh-score is-${tone}` });
    top.createDiv({ cls: "wh-pct", text: `${pct}%` });
    top.createDiv({ cls: "wh-cap", text: "chance to pass 10K views" });
    top.createDiv({ cls: "wh-bar" }).createDiv({ cls: "wh-fill" }).style.width = `${pct}%`;
    el.createEl("p", { text: `Half of posts like this land between ${compact(Math.round(f.low))} and ${compact(Math.round(f.high))} views with ${compact(this.p.settings.followers)} followers.` });
    el.createEl("p", { text: f.signal > 0.12 ? "The wording is stronger than usual." : f.signal < -0.12 ? "The wording is weaker than usual." : "The wording is about average." });
    if (near[0]?.score > 0.45) el.createEl("p", { cls: "wh-copy", text: `This reads like a copy of @${near[0].author}'s post. Copies usually flop.` });
    el.createEl("h4", { text: "Before you post" });
    const ul = el.createEl("ul", { cls: "wh-checks" });
    for (const c of checks(this.text)) ul.createEl("li", { cls: c.ok ? "is-ok" : "is-bad", text: c.text });
    if (near.length) {
      el.createEl("h4", { text: `Closest posts you saved: ${near.filter((m) => m.views >= 10000).length} of ${near.length} passed 10K` });
      for (const m of near.slice(0, 8)) {
        const a = el.createEl("a", { cls: "wh-post", href: `https://x.com/${m.author}/status/${m.id}` });
        a.createDiv({ cls: "wh-views", text: compact(m.views) });
        const b = a.createDiv(); b.createDiv({ cls: "wh-text", text: opening(m.text.replace(/^## Linked article\s*/, ""), 140) }); b.createDiv({ cls: "wh-by", text: `@${m.author}, ${compact(m.followers)}` });
      }
    }
    el.createEl("p", { cls: "wh-note", text: "Reads the text and your follower count only. It can't see your video, timing or who reposts you." });
  }
}
class Tab extends PluginSettingTab {
  constructor(app: App, private p: WillItHit) { super(app, p); }
  display() {
    const s = this.p.settings, el = this.containerEl; el.empty();
    new Setting(el).setName("Your followers").setDesc("The forecast depends on it a lot.").addText((i) => i.setValue(String(s.followers)).onChange(async (v) => { s.followers = parseInt(v.replace(/\D/g, ""), 10) || DEF.followers; await this.p.saveData(s); }));
    new Setting(el).setName("Your handle").setDesc("Your own old posts are left out of the comparison.").addText((i) => i.setValue(s.handle).onChange(async (v) => { s.handle = v.replace("@", "").trim(); await this.p.saveData(s); }));
    new Setting(el).setName("Bookmarks folder").addText((i) => i.setValue(s.bookmarks).onChange(async (v) => { s.bookmarks = v.trim() || DEF.bookmarks; await this.p.saveData(s); }));
    new Setting(el).setName("Use my saved posts as examples").setDesc("Optional. Reads notes made by the X Bookmarks Sync plugin, up to 300 per run. View counts come from fxtwitter.com; only post ids are sent.").addButton((b) => b.setButtonText("Add").onClick(() => void this.p.learn()));
  }
}
