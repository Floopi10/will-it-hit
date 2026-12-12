import { ItemView, WorkspaceLeaf } from "obsidian";
import { extractTweets, type Tweet } from "./core";
import { readPage, type PageRead } from "./dom";

const PARTITION = "persist:x-lab"; // one login shared by all three plugins
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const jitter = (a: number, b: number) => sleep(a + Math.random() * (b - a));

export interface ViewOptions { type: string; title: string; icon: string; tagline: string }

export class XView extends ItemView {
  webview: any;
  tweets = new Map<string, Tweet>();
  followers = 0;
  stopRequested = false;
  bar!: HTMLElement;
  actions!: HTMLElement;
  status!: HTMLElement;
  stage!: HTMLElement;
  panel!: HTMLElement;
  private toggle!: HTMLButtonElement;
  private debuggerOn = false;
  private ready: Promise<void>;
  private resolveReady!: () => void;
  buildActions: (view: XView) => void = () => {};

  constructor(leaf: WorkspaceLeaf, private opts: ViewOptions, buildActions?: (v: XView) => void) {
    super(leaf);
    if (buildActions) this.buildActions = buildActions;
    this.ready = new Promise((r) => (this.resolveReady = r));
  }
  // Obsidian calls these from the parent constructor, before `opts` exists.
  getViewType() { return this.opts?.type ?? ""; }
  getDisplayText() { return this.opts?.title ?? ""; }
  getIcon() { return this.opts?.icon ?? "radar"; }

  async onOpen() {
    const root = this.contentEl;
    root.empty();
    root.addClass("xl-root");
    this.bar = root.createDiv({ cls: "xl-bar" });
    this.bar.createDiv({ cls: "xl-title", text: this.opts.title });
    this.actions = this.bar.createDiv({ cls: "xl-actions" });
    this.toggle = this.bar.createEl("button", { text: "Show X" });
    this.toggle.onclick = () => this.showPanel(this.panel.hasClass("is-hidden"));
    this.status = root.createDiv({ cls: "xl-status", text: this.opts.tagline });
    this.stage = root.createDiv({ cls: "xl-stage" });
    this.webview = this.stage.createEl("webview" as any, { cls: "xl-webview", attr: { src: "https://x.com/home", partition: PARTITION, useragent: UA } });
    this.panel = this.stage.createDiv({ cls: "xl-panel is-hidden" });
    this.showPanel(false);
    this.webview.addEventListener("dom-ready", () => { if (!this.debuggerOn) this.attachDebugger(); this.resolveReady(); });
    this.buildActions(this);
  }
  async onClose() { try { this.contents()?.debugger?.detach(); } catch { /* already detached */ } }

  showPanel(on: boolean) {
    this.panel.toggleClass("is-hidden", !on);
    this.toggle.setText(on ? "Show X" : "Show result");
    this.toggle.toggleClass("is-hidden", !this.panel.childElementCount);
  }
  setStatus(text: string) { this.status?.setText(text); }

  private contents(): any {
    const req = (window as any).require;
    if (!req || !this.webview?.getWebContentsId) return null;
    let remote: any = null;
    try { remote = req("@electron/remote"); } catch { /* not exposed */ }
    if (!remote) { try { remote = req("electron").remote; } catch { /* not exposed */ } }
    try { return remote?.webContents?.fromId(this.webview.getWebContentsId()) ?? null; } catch { return null; }
  }
  // When signed in, X still sends full post data over the network: richer than the page itself.
  private attachDebugger() {
    const wc = this.contents();
    if (!wc?.debugger) return;
    try {
      if (!wc.debugger.isAttached()) wc.debugger.attach("1.3");
      const pending = new Set<string>();
      wc.debugger.on("message", (_e: unknown, method: string, p: any) => {
        if (method === "Network.responseReceived" && /\/graphql\//.test(String(p?.response?.url))) pending.add(p.requestId);
        if (method === "Network.loadingFinished" && pending.delete(p.requestId)) {
          wc.debugger.sendCommand("Network.getResponseBody", { requestId: p.requestId }).then((res: any) => {
            const body = res.base64Encoded ? new TextDecoder().decode(Uint8Array.from(atob(res.body), (c) => c.charCodeAt(0))) : res.body;
            this.add(extractTweets(JSON.parse(body)));
          }).catch(() => {});
        }
      });
      wc.debugger.sendCommand("Network.enable");
      this.debuggerOn = true;
    } catch { this.debuggerOn = false; }
  }

  add(list: Tweet[]) {
    for (const n of list) {
      const o = this.tweets.get(n.id);
      if (!o) { this.tweets.set(n.id, n); continue; }
      this.tweets.set(n.id, {
        ...o,
        text: n.text.length > o.text.length ? n.text : o.text,
        followers: Math.max(o.followers, n.followers), views: Math.max(o.views, n.views), likes: Math.max(o.likes, n.likes),
        reposts: Math.max(o.reposts, n.reposts), replies: Math.max(o.replies, n.replies), quotes: Math.max(o.quotes, n.quotes), bookmarks: Math.max(o.bookmarks, n.bookmarks),
        isRetweet: o.isRetweet || n.isRetweet, isReply: o.isReply || n.isReply, isQuote: o.isQuote || n.isQuote,
        media: o.media === "text" ? n.media : o.media,
      });
    }
  }
  async read(): Promise<PageRead | null> {
    try {
      const r: PageRead = await this.webview.executeJavaScript(`(${readPage.toString()})()`);
      this.add(r.tweets);
      if (r.followers) this.followers = r.followers;
      return r;
    } catch { return null; } // page is navigating
  }
  async goto(url: string): Promise<PageRead | null> {
    await this.ready;
    await this.webview.loadURL(url).catch(() => {}); // redirects reject the promise but still load
    let r: PageRead | null = null;
    for (let i = 0; i < 12; i++) { await sleep(1000); r = await this.read(); if (r?.tweets.length) break; }
    await jitter(800, 1600);
    return r;
  }
  async login() { await this.ready; this.showPanel(false); await this.webview.loadURL("https://x.com/i/flow/login").catch(() => {}); }

  // Scrolls at a human pace until `enough()`, nothing new for `idle` rounds, Stop, or `max` rounds.
  async scroll(o: { enough: () => boolean; max: number; idle: number; label: (n: number) => string; count?: () => number }) {
    const count = o.count ?? (() => this.tweets.size);
    let quiet = 0, last = count();
    for (let i = 0; i < o.max && !this.stopRequested && !o.enough(); i++) {
      try { await this.webview.executeJavaScript("window.scrollBy(0, Math.round(window.innerHeight * 1.4))"); } catch { /* navigating */ }
      await jitter(1400, 2600);
      await this.read();
      const now = count();
      quiet = now > last ? 0 : quiet + 1;
      last = now;
      this.setStatus(o.label(now));
      if (quiet >= o.idle) break;
    }
  }
}
